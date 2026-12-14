import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuditoriaService } from '../auditoria/auditoria.service';
import type { UsuarioSesion } from '../auth/sesion-usuario';
import { nombreArchivo } from '../comun/archivos';
import { AccesoService } from '../departamentos/acceso.service';
import { DocumentosService } from '../documentos/documentos.service';
import { type RespuestaAdjuntos, SapClienteService } from './sap-cliente.service';

export interface ResultadoAdjunto {
  archivo: string;
  // YA_TRAIDO: se trajo antes · ERROR: SAP no lo entregó (se intenta otra vez la próxima)
  estado: 'IMPORTADO' | 'REPETIDO' | 'RECHAZADO' | 'YA_TRAIDO' | 'ERROR';
  documentoId: string | null;
}

/** "Consultar": un documento de ese No. SAP que ya está en el sistema (null = en un departamento ajeno) */
export interface DocumentoEnSistema {
  id: string | null;
  archivo: string | null;
  departamento: string | null;
  carpeta: string | null;
  estadoAprobacion: string | null;
  subidoEn: Date | null;
}

const DESCARGAS_A_LA_VEZ = 3; // adjuntos que se descargan al mismo tiempo (sin saturar SAP)
const FACTURA_CLIENTE = 'FAC'; // estas SÍ pasan por la lectura (número, cliente, vendedor...)

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

/** "Tipo documento" con el nombre que usa SAP */
function tipoParaSap(codigo: string, nombre: string): string {
  if (codigo === 'FPR') return 'Factura de proveedor';
  if (codigo === FACTURA_CLIENTE) return 'Factura de cliente';
  return nombre;
}

/**
 * Los datos de UN adjunto, con los mismos nombres que usa SAP. Los que ya sabemos sin leer el PDF:
 * tipo, No. SAP, nombre y extensión del archivo. Si algún día SAP manda en su respuesta los datos de cada
 * adjunto (objetos con NombreArchivo, DocEntry, Proveedor...), se agregan solos.
 */
export function datosDelAdjunto(
  docNum: number,
  archivo: string,
  crudo: Record<string, unknown>,
  tipoDocumento = 'Factura de proveedor',
): Record<string, unknown> {
  const punto = archivo.lastIndexOf('.');
  const nombre = punto > 0 ? archivo.slice(0, punto) : archivo;
  const extension = punto > 0 ? archivo.slice(punto + 1).toLowerCase() : '';
  const deSap = Object.values(crudo)
    .flatMap((v) => (Array.isArray(v) ? (v as unknown[]) : []))
    .find(
      (o): o is Record<string, unknown> =>
        typeof o === 'object' &&
        o !== null &&
        String((o as Record<string, unknown>).NombreArchivo ?? '').toLowerCase() === nombre.toLowerCase(),
    );
  return {
    'Tipo documento': tipoDocumento,
    NumeroFacturaSAP: docNum,
    NombreArchivo: nombre,
    Extension: extension,
    ...(deSap ?? {}),
  };
}

/** corre fn sobre cada elemento, con máximo `limite` al mismo tiempo */
async function enParalelo<T>(elementos: T[], limite: number, fn: (e: T) => Promise<void>): Promise<void> {
  let siguiente = 0;
  const trabajador = async () => {
    while (siguiente < elementos.length) await fn(elementos[siguiente++]!);
  };
  await Promise.all(Array.from({ length: Math.min(limite, elementos.length) }, trabajador));
}

/**
 * "Traer de SAP": con un No. SAP trae los adjuntos de esa factura y los guarda (por aprobar)
 * en el departamento y submódulo que elige la persona, dentro de la carpeta SAP › año › mes.
 *  - Facturas de cliente (FAC): pasan por la lectura y además guardan los datos de SAP.
 *  - Lo demás (proveedores): NO pasa por la lectura; sus datos son los de SAP.
 * Cada adjunto se recuerda (No. SAP + nombre) en sap_importados: nunca se trae dos veces.
 */
@Injectable()
export class SapService {
  private readonly log = new Logger(SapService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly cliente: SapClienteService,
    private readonly documentos: DocumentosService,
    private readonly acceso: AccesoService,
    private readonly auditoria: AuditoriaService,
  ) {}

  conectado(): boolean {
    return this.cliente.base() !== null;
  }

  async traer(
    pedido: { docNum: number; departamentoId: string; tipo: string },
    usuario: UsuarioSesion,
  ): Promise<{ existe: boolean; adjuntos: ResultadoAdjunto[] }> {
    const { docNum, departamentoId } = pedido;
    if (!this.cliente.base()) throw new ServiceUnavailableException('La conexión con SAP no está configurada');

    // 1. Puede subir a ese departamento y usar ese submódulo (lo mismo que al subir a mano)
    await this.acceso.exigir(usuario, departamentoId, 'subir');
    await this.acceso.exigirNoHistorico(departamentoId);
    const [tipo] = (await this.dataSource.query(
      `SELECT id, codigo, nombre FROM tipos_documento WHERE codigo = $1 AND activo`,
      [pedido.tipo],
    )) as { id: number; codigo: string; nombre: string }[];
    if (!tipo) throw new BadRequestException('Ese submódulo no existe o está inactivo');
    await this.acceso.exigirTipo(usuario, departamentoId, tipo.id);

    // 2. Preguntar a SAP
    let respuesta: RespuestaAdjuntos;
    try {
      respuesta = await this.cliente.adjuntos(docNum);
    } catch (e) {
      this.log.warn(`SAP no respondió para el No. SAP ${docNum}: ${(e as Error).message}`);
      throw new ServiceUnavailableException('SAP no respondió. Intente de nuevo en unos minutos.');
    }
    if (respuesta.tipo === 'no-existe') return { existe: false, adjuntos: [] };

    // lo que ya se trajo de este No. SAP, con el documento donde quedó (si no está en la papelera)
    const filas = (await this.dataSource.query(
      `SELECT s.archivo, d.id AS documento_id
         FROM sap_importados s
         LEFT JOIN documentos d ON d.id = s.documento_id AND d.eliminado_en IS NULL
        WHERE s.doc_num = $1`,
      [docNum],
    )) as { archivo: string; documento_id: string | null }[];
    const yaTraidos = new Map(filas.map((f) => [f.archivo, f.documento_id]));

    // un solo adjunto: ya vino el archivo; varios: se pide cada uno
    const lista =
      respuesta.tipo === 'archivo'
        ? [{ nombre: nombreArchivo(respuesta.nombre), pedir: respuesta.nombre, contenido: respuesta.contenido as Buffer | null }]
        : respuesta.archivos.map((a) => ({ nombre: a, pedir: a, contenido: null as Buffer | null }));

    // 3. Descargar los que faltan, VARIOS A LA VEZ (de 3 en 3): así no se espera uno tras otro
    const pendientes = lista.filter((item) => !yaTraidos.has(item.nombre.slice(0, 255)));
    const inicio = Date.now();
    await enParalelo(pendientes, DESCARGAS_A_LA_VEZ, async (item) => {
      if (item.contenido) return;
      try {
        item.contenido = await this.cliente.descargar(docNum, item.pedir);
      } catch (e) {
        // no se anota en sap_importados: se vuelve a intentar la próxima vez
        this.log.warn(`No se pudo descargar un adjunto del No. SAP ${docNum}: ${(e as Error).message}`);
      }
    });
    if (pendientes.length > 0) {
      this.log.log(`No. SAP ${docNum}: ${pendientes.length} adjunto(s) descargados en ${Date.now() - inicio} ms`);
    }

    // 4. Carpeta SAP › año › mes (se crea si no existe), solo si hay algo nuevo que guardar
    const hayNuevos = pendientes.some((p) => p.contenido);
    const carpetaId = hayNuevos ? await this.carpetaDelMes(departamentoId, usuario) : null;

    // 5. Guardar UNO POR UNO (en orden): dos adjuntos iguales nunca se guardan dos veces
    const consultadoEn = new Date().toISOString();
    const adjuntos: ResultadoAdjunto[] = [];
    for (const item of lista) {
      const nombre = item.nombre.slice(0, 255);
      if (yaTraidos.has(nombre)) {
        // ya se trajo antes: se devuelve dónde está, para el botón "Ver documento"
        adjuntos.push({ archivo: nombre, estado: 'YA_TRAIDO', documentoId: yaTraidos.get(nombre) ?? null });
        continue;
      }
      if (!item.contenido) {
        adjuntos.push({ archivo: nombre, estado: 'ERROR', documentoId: null });
        continue;
      }
      const r = await this.documentos.importarDeSap(item.contenido, nombre, {
        departamentoId,
        carpetaId,
        tipoCodigo: tipo.codigo,
        docNum,
        leer: tipo.codigo === FACTURA_CLIENTE,
        // datos: lo que se muestra en el detalle (nombres de SAP) · respuesta: lo que respondió SAP, por si acaso
        origen: {
          fuente: 'SAP',
          docNum,
          consultadoEn,
          datos: datosDelAdjunto(docNum, nombre, respuesta.crudo, tipoParaSap(tipo.codigo, tipo.nombre)),
          respuesta: respuesta.crudo,
        },
      });
      const documentoId = r.estado === 'SUBIDO' ? r.documento.id : r.estado === 'REPETIDO' ? r.documentoId : null;
      const estado = r.estado === 'SUBIDO' ? 'IMPORTADO' : r.estado === 'REPETIDO' ? 'REPETIDO' : 'RECHAZADO';
      await this.dataSource.query(
        `INSERT INTO sap_importados (doc_num, archivo, estado, documento_id) VALUES ($1, $2, $3, $4)
         ON CONFLICT (doc_num, archivo) DO NOTHING`,
        [docNum, nombre, estado, documentoId],
      );
      if (r.estado === 'SUBIDO') {
        await this.auditoria.registrar(
          { usuario: usuario.correo, ip: null, idPeticion: null },
          {
            accion: 'DOCUMENTO_SUBIDO',
            entidad: 'documento',
            entidadId: r.documento.id,
            detalle: {
              nombre: r.documento.nombreOriginal,
              departamento: r.documento.departamento,
              aprobacion: r.documento.estadoAprobacion,
              sap: docNum,
            },
          },
        );
      }
      adjuntos.push({ archivo: nombre, estado, documentoId });
    }
    return { existe: true, adjuntos };
  }

  // ---------- Consultar (sin ir a SAP): ¿ya está en el sistema? ----------

  /**
   * Busca en el SGD lo que ya se trajo de ese No. SAP (no consulta a SAP).
   * De los departamentos donde la persona no está, solo se dice que existe: no cuál ni dónde.
   */
  async consultar(docNum: number, usuario: UsuarioSesion): Promise<{ docNum: number; documentos: DocumentoEnSistema[] }> {
    const esAdmin = usuario.rol === 'ADMIN';
    const filas = (await this.dataSource.query(
      `SELECT d.id, d.nombre_original, d.estado_aprobacion, d.subido_en, dep.nombre AS departamento,
              ($3 OR EXISTS (SELECT 1 FROM usuario_departamentos ud
                              WHERE ud.usuario_id = $2 AND ud.departamento_id = d.departamento_id)) AS puede_ver
         FROM documentos d
         JOIN departamentos dep ON dep.id = d.departamento_id
        WHERE d.eliminado_en IS NULL
          AND (d.subido_por = $4
               OR d.id IN (SELECT documento_id FROM sap_importados WHERE doc_num = $1 AND documento_id IS NOT NULL))
        ORDER BY d.subido_en, d.nombre_original`,
      [docNum, usuario.id, esAdmin, `sap:${docNum}`],
    )) as {
      id: string;
      nombre_original: string;
      estado_aprobacion: string;
      subido_en: Date;
      departamento: string;
      puede_ver: boolean;
    }[];

    // ruta de carpetas (SAP › 2026 › 12 - Diciembre) de los que sí puede ver
    const visibles = filas.filter((f) => f.puede_ver).map((f) => f.id);
    const rutas = new Map<string, string>();
    if (visibles.length > 0) {
      const r = (await this.dataSource.query(
        `WITH RECURSIVE sube AS (
           SELECT d.id AS doc_id, c.padre_id, c.nombre, 1 AS nivel
             FROM documentos d JOIN carpetas c ON c.id = d.carpeta_id
            WHERE d.id = ANY($1::uuid[])
           UNION ALL
           SELECT s.doc_id, p.padre_id, p.nombre, s.nivel + 1
             FROM sube s JOIN carpetas p ON p.id = s.padre_id
         )
         SELECT doc_id, string_agg(nombre, ' › ' ORDER BY nivel DESC) AS ruta FROM sube GROUP BY doc_id`,
        [visibles],
      )) as { doc_id: string; ruta: string }[];
      for (const x of r) rutas.set(x.doc_id, x.ruta);
    }

    return {
      docNum,
      documentos: filas.map((f) =>
        f.puede_ver
          ? {
              id: f.id,
              archivo: f.nombre_original,
              departamento: f.departamento,
              carpeta: rutas.get(f.id) ?? null,
              estadoAprobacion: f.estado_aprobacion,
              subidoEn: f.subido_en,
            }
          : { id: null, archivo: null, departamento: null, carpeta: null, estadoAprobacion: null, subidoEn: null },
      ),
    };
  }

  // ---------- Carpetas SAP › 2026 › 12 - Diciembre ----------

  /** la carpeta del mes actual dentro de SAP › año; crea las que falten */
  private async carpetaDelMes(departamentoId: string, usuario: UsuarioSesion): Promise<string> {
    const hoy = new Date();
    const mes = `${String(hoy.getMonth() + 1).padStart(2, '0')} - ${MESES[hoy.getMonth()]}`; // "12 - Diciembre": se ordenan bien
    const sap = await this.carpeta(departamentoId, null, 'SAP', usuario);
    const anio = await this.carpeta(departamentoId, sap, String(hoy.getFullYear()), usuario);
    return this.carpeta(departamentoId, anio, mes, usuario);
  }

  /** busca la carpeta por nombre (sin contar la papelera); si no existe, la crea */
  private async carpeta(
    departamentoId: string,
    padreId: string | null,
    nombre: string,
    usuario: UsuarioSesion,
  ): Promise<string> {
    const buscar = async () =>
      ((await this.dataSource.query(
        `SELECT id FROM carpetas
          WHERE departamento_id = $1 AND padre_id IS NOT DISTINCT FROM $2::uuid
            AND lower(nombre) = lower($3) AND eliminado_en IS NULL
          LIMIT 1`,
        [departamentoId, padreId, nombre],
      )) as { id: string }[])[0]?.id;

    const existente = await buscar();
    if (existente) return existente;
    try {
      const [nueva] = (await this.dataSource.query(
        `INSERT INTO carpetas (departamento_id, padre_id, nombre, creado_por) VALUES ($1, $2, $3, $4) RETURNING id`,
        [departamentoId, padreId, nombre, usuario.id],
      )) as { id: string }[];
      await this.auditoria.registrar(
        { usuario: usuario.correo, ip: null, idPeticion: null },
        {
          accion: 'CARPETA_CREADA',
          entidad: 'carpeta',
          entidadId: nueva!.id,
          detalle: { nombre, departamentoId, origen: 'SAP' },
        },
      );
      return nueva!.id;
    } catch (e) {
      // dos personas trajeron de SAP al mismo tiempo y la otra la creó primero: se usa esa
      const otra = await buscar();
      if (otra) return otra;
      throw e;
    }
  }
}