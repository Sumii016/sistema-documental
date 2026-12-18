import { BadRequestException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuditoriaService } from '../auditoria/auditoria.service';
import type { ContextoPeticion } from '../auditoria/contexto-peticion.decorator';
import type { UsuarioSesion } from '../auth/sesion-usuario';
import { hoyHonduras } from '../comun/hoy-honduras';
import { AccesoService } from '../departamentos/acceso.service';
import { Departamento } from '../departamentos/departamento.entity';
import { Documento } from '../documentos/documentos.entity';
import { DocumentosService } from '../documentos/documentos.service';
import { TipoDocumento } from '../tipos-documento/tipo-documento.entity';
import { archivoDeFila, docNumDeFila, type FilaSap, SapClienteService } from './sap-cliente.service';

export interface ResultadoAdjunto {
  archivo: string;
  // YA_TRAIDO: se trajo antes · ERROR: SAP no lo entregó (se intenta otra vez la próxima)
  estado: 'IMPORTADO' | 'REPETIDO' | 'RECHAZADO' | 'YA_TRAIDO' | 'ERROR';
  documentoId: string | null;
}

/** Una factura de SAP con sus adjuntos (al buscar por No. de factura del proveedor pueden salir varias) */
export interface FacturaTraida {
  docNum: number;
  facturaProveedor: string | null;
  proveedor: string | null;
  adjuntos: ResultadoAdjunto[];
}

/** texto de un dato de SAP (o null si viene vacío) */
function texto(v: unknown): string | null {
  if (typeof v === 'number') return String(v);
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

/** lo que escribió la persona: un No. SAP o un No. de factura del proveedor (se averigua solo) */
export function textoBuscado(v: string | null | undefined): string {
  const t = v?.trim() ?? '';
  if (!t) throw new BadRequestException('Escriba el No. SAP o el No. de factura del proveedor');
  return t;
}

/** solo números (y en rango): puede ser un No. SAP */
function comoNoSap(t: string): number | null {
  if (!/^\d{1,10}$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 && n <= 2_000_000_000 ? n : null;
}

/** "Consultar": un documento que ya está en el sistema (null = la persona no lo puede ver) */
export interface DocumentoEnSistema {
  id: string | null;
  archivo: string | null;
  departamento: string | null;
  carpeta: string | null;
  estadoAprobacion: string | null;
  subidoEn: Date | null;
  docNum: number | null; // No. SAP
  facturaProveedor: string | null; // No. de factura del proveedor (si SAP lo mandó)
}

const DESCARGAS_A_LA_VEZ = 3; // adjuntos que se descargan al mismo tiempo (sin saturar SAP)
const FACTURA_CLIENTE = 'FAC'; // estas SÍ pasan por la lectura (número, cliente, vendedor...)

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

/** corre fn sobre cada elemento, con máximo `limite` al mismo tiempo */
async function enParalelo<T>(elementos: T[], limite: number, fn: (e: T) => Promise<void>): Promise<void> {
  let siguiente = 0;
  const trabajador = async () => {
    while (siguiente < elementos.length) await fn(elementos[siguiente++]!);
  };
  await Promise.all(Array.from({ length: Math.min(limite, elementos.length) }, trabajador));
}

/**
 * "Traer de SAP": con UN solo dato (No. SAP o No. de factura del proveedor) trae los adjuntos y los guarda (por aprobar)
 * en el departamento y submódulo que elige la persona, dentro de la carpeta SAP › año › mes.
 *  - Facturas de cliente (FAC): pasan por la lectura y además guardan los datos de SAP.
 *  - Lo demás (proveedores): NO pasa por la lectura; sus datos son los que manda SAP (cada fila del JSON).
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
    pedido: { buscar: string; departamentoId: string; tipo: string },
    usuario: UsuarioSesion,
    ctx: ContextoPeticion,
  ): Promise<{ existe: boolean; facturas: FacturaTraida[] }> {
    const { departamentoId } = pedido;
    const buscado = textoBuscado(pedido.buscar);
    if (!this.cliente.base()) throw new ServiceUnavailableException('La conexión con SAP no está configurada');

    // 1. Puede subir a ese departamento y usar ese submódulo (lo mismo que al subir a mano)
    await this.acceso.exigir(usuario, departamentoId, 'subir');
    await this.acceso.exigirNoHistorico(departamentoId);
    // antes de ir a SAP: si no, el adjunto quedaría anotado como RECHAZADO y nunca se volvería a traer
    if (!(await this.dataSource.getRepository(Departamento).existsBy({ id: departamentoId, activo: true }))) {
      throw new NotFoundException('No encontrado');
    }
    const [tipo] = (await this.dataSource.query(
      `SELECT id, codigo, nombre FROM tipos_documento WHERE codigo = $1 AND activo`,
      [pedido.tipo],
    )) as { id: number; codigo: string; nombre: string }[];
    if (!tipo) throw new BadRequestException('Ese submódulo no existe o está inactivo');
    await this.acceso.exigirTipo(usuario, departamentoId, tipo.id);

    // 2. Preguntar a SAP: una fila por adjunto, con los datos de su factura.
    //    Si son solo números, primero como No. SAP; si no aparece (o tiene letras), como No. de factura del proveedor.
    let filas: FilaSap[];
    try {
      const noSap = comoNoSap(buscado);
      filas = noSap !== null ? await this.cliente.buscar({ docNum: noSap }) : [];
      if (filas.length === 0) filas = await this.cliente.buscar({ numAtCard: buscado });
    } catch (e) {
      this.log.warn(`SAP no respondió (${buscado}): ${(e as Error).message}`);
      throw new ServiceUnavailableException('SAP no respondió. Intente de nuevo en unos minutos.');
    }
    if (filas.length === 0) return { existe: false, facturas: [] };

    const items: { fila: FilaSap; docNum: number; archivo: string; contenido: Buffer | null }[] = [];
    for (const fila of filas) {
      const docNum = docNumDeFila(fila);
      const archivo = archivoDeFila(fila);
      if (docNum === null || archivo === null) {
        this.log.warn(`SAP mandó una fila sin No. SAP o sin nombre de archivo (${buscado})`);
        continue;
      }
      items.push({ fila, docNum, archivo: archivo.slice(0, 255), contenido: null });
    }

    // lo que ya se trajo de esas facturas, con el documento donde quedó (si no está en la papelera)
    const docNums = [...new Set(items.map((i) => i.docNum))];
    const previos = (await this.dataSource.query(
      `SELECT s.doc_num, s.archivo, d.id AS documento_id
         FROM sap_importados s
         LEFT JOIN documentos d ON d.id = s.documento_id AND d.eliminado_en IS NULL
        WHERE s.doc_num = ANY($1)`,
      [docNums],
    )) as { doc_num: number | string; archivo: string; documento_id: string | null }[];
    const clave = (docNum: number, archivo: string) => `${docNum}|${archivo}`;
    const yaTraidos = new Map(previos.map((p) => [clave(Number(p.doc_num), p.archivo), p.documento_id]));

    // 3. Descargar los que faltan, VARIOS A LA VEZ (de 3 en 3): así no se espera uno tras otro
    const pendientes = items.filter((i) => !yaTraidos.has(clave(i.docNum, i.archivo)));
    const inicio = Date.now();
    await enParalelo(pendientes, DESCARGAS_A_LA_VEZ, async (i) => {
      try {
        i.contenido = await this.cliente.descargar(i.docNum, i.archivo);
      } catch (e) {
        // no se anota en sap_importados: se vuelve a intentar la próxima vez
        this.log.warn(`No se pudo descargar un adjunto del No. SAP ${i.docNum}: ${(e as Error).message}`);
      }
    });
    if (pendientes.length > 0) {
      this.log.log(`${buscado}: ${pendientes.length} adjunto(s) descargados en ${Date.now() - inicio} ms`);
    }

    // 4. Carpeta SAP › año › mes (se crea si no existe), solo si hay algo nuevo que guardar
    const hayNuevos = pendientes.some((p) => p.contenido);
    const carpetaId = hayNuevos ? await this.carpetaDelMes(departamentoId, usuario, ctx) : null;

    // 5. Guardar UNO POR UNO (en orden): dos adjuntos iguales nunca se guardan dos veces
    const consultadoEn = new Date().toISOString();
    const leer = tipo.codigo === FACTURA_CLIENTE;
    const facturas = new Map<number, FacturaTraida>();
    for (const i of items) {
      let factura = facturas.get(i.docNum);
      if (!factura) {
        factura = {
          docNum: i.docNum,
          facturaProveedor: texto(i.fila.FacturaProveedor),
          proveedor: texto(i.fila.Proveedor),
          adjuntos: [],
        };
        facturas.set(i.docNum, factura);
      }
      const previo = clave(i.docNum, i.archivo);
      if (yaTraidos.has(previo)) {
        // ya se trajo antes: se devuelve dónde está, para el botón "Ver documento"
        factura.adjuntos.push({ archivo: i.archivo, estado: 'YA_TRAIDO', documentoId: yaTraidos.get(previo) ?? null });
        continue;
      }
      if (!i.contenido) {
        factura.adjuntos.push({ archivo: i.archivo, estado: 'ERROR', documentoId: null });
        continue;
      }
      const r = await this.documentos.importarDeSap(i.contenido, i.archivo, {
        departamentoId,
        carpetaId,
        tipoCodigo: tipo.codigo,
        docNum: i.docNum,
        leer,
        // proveedores: número y proveedor salen de SAP (así se pueden buscar); clientes: los llena la lectura
        campos: leer
          ? undefined
          : { numeroDocumento: texto(i.fila.FacturaProveedor), nombreTercero: texto(i.fila.Proveedor) },
        // datos: la fila de SAP tal cual (es lo que se muestra en el detalle)
        origen: { fuente: 'SAP', docNum: i.docNum, consultadoEn, datos: i.fila },
      });
      const documentoId = r.estado === 'SUBIDO' ? r.documento.id : r.estado === 'REPETIDO' ? r.documentoId : null;
      const estado = r.estado === 'SUBIDO' ? 'IMPORTADO' : r.estado === 'REPETIDO' ? 'REPETIDO' : 'RECHAZADO';
      await this.dataSource.query(
        `INSERT INTO sap_importados (doc_num, archivo, estado, documento_id) VALUES ($1, $2, $3, $4)
         ON CONFLICT (doc_num, archivo) DO NOTHING`,
        [i.docNum, i.archivo, estado, documentoId],
      );
      if (r.estado === 'SUBIDO') {
        await this.auditoria.registrar(ctx, {
          accion: 'DOCUMENTO_SUBIDO',
          entidad: 'documento',
          entidadId: r.documento.id,
          detalle: {
            nombre: r.documento.nombreOriginal,
            departamento: r.documento.departamento,
            aprobacion: r.documento.estadoAprobacion,
            sap: i.docNum,
          },
        });
      }
      factura.adjuntos.push({ archivo: i.archivo, estado, documentoId });
    }
    return { existe: true, facturas: [...facturas.values()] };
  }

  // ---------- Consultar (sin ir a SAP): ¿ya está en el sistema? ----------

  /**
   * Busca en el SGD lo que ya se trajo, por No. SAP o por No. de factura del proveedor (no consulta a SAP).
   * Un solo dato: se compara con los dos.
   * De lo que la persona no puede ver (departamento, submódulo o sin aprobar), solo se dice que existe.
   */
  async consultar(
    pedido: { buscar: string },
    usuario: UsuarioSesion,
  ): Promise<{ buscado: string; documentos: DocumentoEnSistema[] }> {
    const buscado = textoBuscado(pedido.buscar);
    const filas = (await this.dataSource.query(
      `SELECT d.id, d.nombre_original, d.estado_aprobacion, d.subido_en, dep.nombre AS departamento,
              d.origen->>'docNum' AS doc_num, d.origen->'datos'->>'FacturaProveedor' AS factura_proveedor
         FROM documentos d
         JOIN departamentos dep ON dep.id = d.departamento_id
        WHERE d.eliminado_en IS NULL
          AND (d.subido_por = 'sap:' || $1
               OR d.id IN (SELECT documento_id FROM sap_importados WHERE doc_num::text = $1 AND documento_id IS NOT NULL)
               OR upper(trim(d.origen->'datos'->>'FacturaProveedor')) = upper(trim($1)))
        ORDER BY d.subido_en, d.nombre_original`,
      [buscado],
    )) as {
      id: string;
      doc_num: string | null;
      factura_proveedor: string | null;
      nombre_original: string;
      estado_aprobacion: string;
      subido_en: Date;
      departamento: string;
    }[];

    // ruta de carpetas (SAP › 2026 › 12 - Diciembre) de los que sí puede ver
    const visibles = await this.idsVisibles(
      filas.map((f) => f.id),
      usuario,
    );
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
      buscado,
      documentos: filas.map((f) =>
        visibles.includes(f.id)
          ? {
              id: f.id,
              archivo: f.nombre_original,
              departamento: f.departamento,
              carpeta: rutas.get(f.id) ?? null,
              estadoAprobacion: f.estado_aprobacion,
              subidoEn: f.subido_en,
              docNum: f.doc_num ? Number(f.doc_num) : null,
              facturaProveedor: f.factura_proveedor,
            }
          : {
              id: null,
              archivo: null,
              departamento: null,
              carpeta: null,
              estadoAprobacion: null,
              subidoEn: null,
              docNum: null,
              facturaProveedor: null,
            },
      ),
    };
  }

  /** de esos documentos, los que la persona puede abrir: las mismas reglas que al buscar documentos */
  private async idsVisibles(ids: string[], usuario: UsuarioSesion): Promise<string[]> {
    const departamentos = await this.acceso.departamentosVisibles(usuario); // null = ADMIN (todos)
    if (ids.length === 0 || departamentos?.length === 0) return [];
    const consulta = this.dataSource
      .getRepository(Documento)
      .createQueryBuilder('d')
      .innerJoin(TipoDocumento, 't', 't.id = d.tipoDocumentoId')
      .select('d.id', 'id')
      .where('d.id IN (:...ids)', { ids });
    if (departamentos) consulta.andWhere('d.departamentoId IN (:...departamentos)', { departamentos });
    this.acceso.filtrarPorTipo(consulta, usuario);
    this.acceso.filtrarPorAprobacion(consulta, usuario);
    return (await consulta.getRawMany<{ id: string }>()).map((f) => f.id);
  }

  // ---------- Carpetas SAP › 2026 › 12 - Diciembre ----------

  /** la carpeta del mes actual dentro de SAP › año; crea las que falten */
  private async carpetaDelMes(departamentoId: string, usuario: UsuarioSesion, ctx: ContextoPeticion): Promise<string> {
    const [anioActual, numero] = hoyHonduras().split('-');
    const mes = `${numero} - ${MESES[Number(numero) - 1]}`; // "12 - Diciembre": se ordenan bien
    const sap = await this.carpeta(departamentoId, null, 'SAP', usuario, ctx);
    const anio = await this.carpeta(departamentoId, sap, anioActual, usuario, ctx);
    return this.carpeta(departamentoId, anio, mes, usuario, ctx);
  }

  /** busca la carpeta por nombre (sin contar la papelera); si no existe, la crea */
  private async carpeta(
    departamentoId: string,
    padreId: string | null,
    nombre: string,
    usuario: UsuarioSesion,
    ctx: ContextoPeticion,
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
      await this.auditoria.registrar(ctx, {
        accion: 'CARPETA_CREADA',
        entidad: 'carpeta',
        entidadId: nueva!.id,
        detalle: { nombre, departamentoId, origen: 'SAP' },
      });
      return nueva!.id;
    } catch (e) {
      // dos personas trajeron de SAP al mismo tiempo y la otra la creó primero: se usa esa
      const otra = await buscar();
      if (otra) return otra;
      throw e;
    }
  }
}