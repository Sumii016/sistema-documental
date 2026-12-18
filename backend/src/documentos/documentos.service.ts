import { createHash, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, DataSource, IsNull, Repository, SelectQueryBuilder } from 'typeorm';
import type { UsuarioSesion } from '../auth/sesion-usuario';
import { Carpeta } from '../carpetas/carpeta.entity';
import { AccesoService } from '../departamentos/acceso.service';
import { Departamento } from '../departamentos/departamento.entity';
import { escaparLike, nombreArchivo } from '../comun/archivos';
import { validarDatos } from '../tipos-documento/campos';
import { StorageService } from '../storage/storage.service';
import { TipoDocumento } from '../tipos-documento/tipo-documento.entity';
import { Documento, type EstadoAprobacion } from './documentos.entity';
import { SolicitudEdicion } from './solicitud-edicion.entity';
import {
  ActualizarDocumentoDto,
  BuscarDocumentosDto,
  ListarDocumentosDto,
  PorClasificarDto,
  SubirDocumentoDto,
  SubirLoteDto,
} from './dto/documento.dto';
import { FORMATOS, MIME_XLS, MIME_XLSX, detectarTipoDocumento } from './tipos-archivo';

// El sistema empezó en 2026: no se buscan fechas anteriores (ni futuras)
export const FECHA_INICIO = '2026-01-01';
const hoyHonduras = () => new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString().slice(0, 10);

/** Días que un documento o carpeta se puede restaurar desde la papelera (luego se oculta, NO se borra) */
const diasPapelera = () => Math.max(1, Number(process.env.PAPELERA_DIAS) || 30);
// Zona horaria de la empresa: "este mes" y "por día" se cuentan con la hora de Honduras
const ZONA = 'America/Tegucigalpa';
// Primer instante del mes actual en Honduras (SQL)
const INICIO_MES = `(date_trunc('month', now() AT TIME ZONE '${ZONA}') AT TIME ZONE '${ZONA}')`;

/** Las últimas `n` fechas (aaaa-mm-dd) hasta hoy, en hora de Honduras */
function ultimosDias(n: number): string[] {
  const hoy = new Date(`${hoyHonduras()}T00:00:00Z`);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(hoy);
    d.setUTCDate(hoy.getUTCDate() - (n - 1 - i));
    return d.toISOString().slice(0, 10);
  });
}

/** facturas cliente (FAC): datos que siempre deben venir. El navegador se puede saltar, el backend no */
const OBLIGATORIOS_FAC: Record<string, string> = {
  numeroDocumento: 'número',
  fechaDocumento: 'fecha',
  codigoCliente: 'código de cliente',
  nombreTercero: 'nombre del cliente',
  vendedor: 'vendedor',
  tipoVenta: 'tipo de venta',
};

function exigirDatosFacturaCliente(datos: Record<string, unknown>) {
  const faltan = Object.keys(OBLIGATORIOS_FAC)
  .filter((campo) => !datos[campo])
  .map((campo) => OBLIGATORIOS_FAC[campo]);
  if (faltan.length > 0) {
    throw new BadRequestException(`Para Facturas Cliente falta: ${faltan.join(', ')}`);
  } 
}

export interface DocumentoVista {
  id: string;
  nombreOriginal: string;
  mimeType: string;
  tamanoBytes: number;
  tipo: string;
  tipoCodigo: string;
  numeroDocumento: string | null;
  rtn: string | null;
  nombre: string | null;
  fechaDocumento: string | null;
  codigoCliente: string | null;
  vendedor: string | null;
  tipoVenta: string | null;
  ordenCompra: string | null;
  /** campos propios del submódulo: { "numero_contrato": "C-2026-045" } */
  datos: Record<string, string>;
  /** de dónde vino (SAP): lo que respondió el otro sistema. null = lo subió una persona */
  origen: Record<string, unknown> | null;
  estadoLectura: string;
  departamentoId: string;
  departamento: string;
  carpetaId: string | null;
  carpeta: string | null;
  subidoPor: string;
  subidoEn: Date;
  estadoAprobacion: EstadoAprobacion;
  motivoRechazo: string | null;
  revisadoEn: Date | null;
}

/** Carga masiva: cómo le fue a cada archivo */
export interface ResultadoArchivo {
  nombre: string;
  estado: 'SUBIDO' | 'REPETIDO' | 'ERROR';
  mensaje?: string;
  documento?: DocumentoVista;
}

/** Resultado de editar: el documento y por qué se editó (para la auditoría) */
export interface EdicionHecha {
  documento: DocumentoVista;
  justificacion: string | null;
  solicitudId: string | null;
}

@Injectable()
export class DocumentosService {
  constructor(
    @InjectRepository(Documento)
    private readonly documentos: Repository<Documento>,
    @InjectRepository(Carpeta)
    private readonly carpetas: Repository<Carpeta>,
    @InjectRepository(TipoDocumento)
    private readonly tipos: Repository<TipoDocumento>,
    private readonly dataSource: DataSource,
    private readonly storage: StorageService,
    private readonly acceso: AccesoService,
  ) {}

  // ---------- Subir ----------

  async subir(
    archivo: Express.Multer.File | undefined,
    dto: SubirDocumentoDto,
    usuario: UsuarioSesion,
    // carga masiva: los obligatorios no se piden (la lectura los llena después y se corrigen al revisar)
    opciones: { exigirObligatorios?: boolean } = {},
  ): Promise<DocumentoVista> {
    // 1. Permiso primero: quien no puede subir no debe averiguar nada más
    await this.acceso.exigir(usuario, dto.departamentoId, 'subir');
    const departamento = await this.dataSource
      .getRepository(Departamento)
      .findOneBy({ id: dto.departamentoId, activo: true });
    if (!departamento) throw new NotFoundException('No encontrado');
    if (dto.carpetaId) await this.carpetaActivaDe(dto.carpetaId, dto.departamentoId);

    // 2. El archivo, por su CONTENIDO
    if (!archivo || archivo.size === 0) throw new BadRequestException('Falta el archivo');
    const tipo = detectarTipoDocumento(archivo.buffer);
    if (!tipo) {
      throw new BadRequestException('Solo se aceptan PDF, PNG, JPEG o Excel (.xlsx, .xls) sin macros');
    }

    // 3. Duplicado dentro del mismo departamento (no se revela si está en otro)
    const sha256 = createHash('sha256').update(archivo.buffer).digest('hex');
    if (await this.documentos.existsBy({ sha256, departamentoId: dto.departamentoId, eliminadoEn: IsNull() })) {
      throw new ConflictException('Este archivo ya está en el departamento');
    }

    const tipoDoc = await this.tipoPorCodigo(dto.tipo ?? 'OTR');
    // solo se sube a un submódulo que la persona tiene asignado en ese departamento
    await this.acceso.exigirTipo(usuario, dto.departamentoId, tipoDoc.id);

    if (tipoDoc.codigo === 'FAC') {
      exigirDatosFacturaCliente({
        numeroDocumento: dto.numeroDocumento,
        fechaDocumento: dto.fechaDocumento,
        codigoCliente: dto.codigoCliente,
        nombreTercero: dto.nombre,
        vendedor: dto.vendedor,
        tipoVenta: dto.tipoVenta,
      });
    }
    // campos propios del submódulo: solo los definidos, cada uno en su formato
    const datos = validarDatos(tipoDoc.campos, dto.datos ?? {}, {
      exigirObligatorios: opciones.exigirObligatorios !== false,
    });

    // 4. Aprobación: lo que sube el jefe del departamento (o ADMIN) entra aprobado;
    //    lo de los demás espera a que el jefe lo revise
    const autoAprobado = await this.acceso.puedeAprobar(usuario, dto.departamentoId);

    // 5. Guardar: fila + archivo, todo o nada
    const id = randomUUID();
    const hoy = new Date();
    // Separado por departamento (su id, que nunca cambia): permite permisos, respaldos y
    // retención por departamento en S3. Renombrar o mover carpetas NO cambia la clave.
    const clave = `DOC/${dto.departamentoId}/${hoy.getFullYear()}/${String(hoy.getMonth() + 1).padStart(2, '0')}/${id}.${tipo.ext}`;
    const esExcel = tipo.mime === MIME_XLSX || tipo.mime === MIME_XLS;

    await this.dataSource.transaction(async (tx) => {
      await tx.insert(Documento, {
        id,
        tipoDocumentoId: tipoDoc.id,
        departamentoId: dto.departamentoId,
        carpetaId: dto.carpetaId ?? null,
        objectKey: clave,
        nombreOriginal: nombreArchivo(archivo.originalname).slice(0, 255),
        mimeType: tipo.mime,
        tamanoBytes: archivo.size,
        sha256,
        subidoPor: usuario.correo,
        numeroDocumento: dto.numeroDocumento ?? null,
        rtn: dto.rtn ?? null,
        nombreTercero: dto.nombre ?? null,
        fechaDocumento: dto.fechaDocumento ?? null,
        codigoCliente: dto.codigoCliente ?? null,
        vendedor: dto.vendedor ?? null,
        tipoVenta: dto.tipoVenta?.toUpperCase() ?? null,
        ordenCompra: dto.ordenCompra ?? null,
        datos,
        // Excel ya trae sus datos; PDF e imágenes esperan la lectura automática (B7)
        estadoLectura: esExcel ? 'NO_APLICA' : 'PENDIENTE',
        estadoAprobacion: autoAprobado ? 'APROBADO' : 'PENDIENTE',
        revisadoPor: autoAprobado ? usuario.id : null,
        revisadoEn: autoAprobado ? hoy : null,
      });
      await this.storage.subir(clave, archivo.buffer, tipo.mime);
    });

    return this.vista(id);
  }

  // ---------- Escaneos (impresoras) ----------

  /**
   * Un escaneo que dejó una impresora en su carpeta (lo llama el importador, no una persona).
   * Entra SIEMPRE por aprobar, como "Otro", en el departamento y carpeta de esa impresora:
   * el jefe (o quien tiene "Aprobar") lo revisa en Aprobaciones; la lectura sugiere el tipo.
   * Mismas reglas de contenido que la subida normal: solo PDF/imagen reales, sin repetidos.
   */
  async importarEscaneo(
    contenido: Buffer,
    nombreArchivo: string,
    destino: { departamentoId: string; carpetaId: string | null; origen: string },
  ): Promise<{ estado: 'SUBIDO'; documento: DocumentoVista } | { estado: 'REPETIDO' | 'NO_PERMITIDO' }> {
    // el departamento y la carpeta pueden haber cambiado desde que se configuró la impresora
    const departamento = await this.dataSource
      .getRepository(Departamento)
      .findOneBy({ id: destino.departamentoId, activo: true });
    if (!departamento) return { estado: 'NO_PERMITIDO' };
    const carpeta = destino.carpetaId
      ? await this.carpetas.findOneBy({ id: destino.carpetaId, departamentoId: destino.departamentoId, eliminadoEn: IsNull() })
      : null;

    // por su CONTENIDO: una impresora solo manda PDF o imágenes (nada de Excel ni otros)
    const tipo = detectarTipoDocumento(contenido);
    if (!tipo || tipo.mime === MIME_XLSX || tipo.mime === MIME_XLS) return { estado: 'NO_PERMITIDO' };

    const sha256 = createHash('sha256').update(contenido).digest('hex');
    if (await this.documentos.existsBy({ sha256, departamentoId: destino.departamentoId, eliminadoEn: IsNull() })) {
      return { estado: 'REPETIDO' };
    }

    const otro = await this.tipoPorCodigo('OTR');
    const id = randomUUID();
    const hoy = new Date();
    const clave = `DOC/${destino.departamentoId}/${hoy.getFullYear()}/${String(hoy.getMonth() + 1).padStart(2, '0')}/${id}.${tipo.ext}`;
    await this.dataSource.transaction(async (tx) => {
      await tx.insert(Documento, {
        id,
        tipoDocumentoId: otro.id,
        departamentoId: destino.departamentoId,
        // si la carpeta configurada ya no existe, a la raíz (mejor que perder el escaneo)
        carpetaId: carpeta?.id ?? null,
        objectKey: clave,
        nombreOriginal: nombreArchivo.slice(0, 255),
        mimeType: tipo.mime,
        tamanoBytes: contenido.length,
        sha256,
        subidoPor: `escaner:${destino.origen}`,
        datos: {},
        estadoLectura: 'PENDIENTE', // la cola lo lee y sugiere el tipo ("Por clasificar")
        estadoAprobacion: 'PENDIENTE', // siempre lo revisa una persona
      });
      await this.storage.subir(clave, contenido, tipo.mime);
    });
    return { estado: 'SUBIDO', documento: await this.vista(id) };
  }

    /**
   * Un adjunto que vino de SAP (lo llama el conector SAP, no una persona).
   * Igual que un escaneo: entra POR APROBAR en el departamento configurado, pero con el submódulo
   * configurado (Facturas Proveedores) y acepta también Excel. El No. SAP queda en "subido por"
   * ("sap:10001223"), así se encuentra buscando ese número.
   */
  async importarDeSap(
    contenido: Buffer,
    nombreArchivo: string,
    destino: {
      departamentoId: string;
      carpetaId: string | null;
      tipoCodigo: string;
      docNum: number;
      leer: boolean; // true = pasa por la lectura (facturas de cliente); false = sus datos son los de SAP
      campos?: { numeroDocumento: string | null; nombreTercero: string | null }; // de SAP, para poder buscarlo
      origen: Record<string, unknown>; // los datos de SAP: se muestran en el detalle
    },
  ): Promise<
    | { estado: 'SUBIDO'; documento: DocumentoVista }
    | { estado: 'REPETIDO'; documentoId: string } // ya estaba: se devuelve cuál es, para el enlace
    | { estado: 'NO_PERMITIDO' }
  > {
    const departamento = await this.dataSource
      .getRepository(Departamento)
      .findOneBy({ id: destino.departamentoId, activo: true });
    if (!departamento) return { estado: 'NO_PERMITIDO' };
    const carpeta = destino.carpetaId
      ? await this.carpetas.findOneBy({ id: destino.carpetaId, departamentoId: destino.departamentoId, eliminadoEn: IsNull() })
      : null;

    // por su CONTENIDO (no por el nombre): PDF, imagen o Excel sin macros
    const tipo = detectarTipoDocumento(contenido);
    if (!tipo) return { estado: 'NO_PERMITIDO' };

    const sha256 = createHash('sha256').update(contenido).digest('hex');
    const existente = await this.documentos.findOne({
      select: { id: true },
      where: { sha256, departamentoId: destino.departamentoId, eliminadoEn: IsNull() },
    });
    if (existente) return { estado: 'REPETIDO', documentoId: existente.id };

    const tipoDoc = await this.tipoPorCodigo(destino.tipoCodigo);
    const id = randomUUID();
    const esExcel = tipo.mime === MIME_XLSX || tipo.mime === MIME_XLS;
    const hoy = new Date();
    const clave = `DOC/${destino.departamentoId}/${hoy.getFullYear()}/${String(hoy.getMonth() + 1).padStart(2, '0')}/${id}.${tipo.ext}`;
    await this.dataSource.transaction(async (tx) => {
      await tx.insert(Documento, {
        id,
        tipoDocumentoId: tipoDoc.id,
        departamentoId: destino.departamentoId,
        carpetaId: carpeta?.id ?? null,
        objectKey: clave,
        nombreOriginal: nombreArchivo.slice(0, 255),
        mimeType: tipo.mime,
        tamanoBytes: contenido.length,
        sha256,
        subidoPor: `sap:${destino.docNum}`,
        numeroDocumento: destino.campos?.numeroDocumento?.slice(0, 50) ?? null,
        nombreTercero: destino.campos?.nombreTercero?.slice(0, 150) ?? null,
        datos: {},
        origen: destino.origen as Documento['origen'],
        // facturas de cliente: la lectura llena número, cliente, vendedor...; lo demás usa solo los datos de SAP
        estadoLectura: destino.leer && !esExcel ? 'PENDIENTE' : 'NO_APLICA',
        estadoAprobacion: 'PENDIENTE', // siempre lo revisa una persona
      });
      await this.storage.subir(clave, contenido, tipo.mime);
    });
    return { estado: 'SUBIDO', documento: await this.vista(id) };
  }

  // ---------- Carga masiva ----------

  /**
   * Sube varios archivos al MISMO departamento, carpeta y submódulo.
   * Cada archivo pasa por las mismas reglas que la subida normal (contenido real, duplicados, permisos).
   * Un archivo con problema (repetido, formato no permitido) no detiene a los demás: se informa en el resultado.
   */
  async subirLote(
    archivos: Express.Multer.File[],
    dto: SubirLoteDto,
    usuario: UsuarioSesion,
  ): Promise<ResultadoArchivo[]> {
    // 1. Lo que vale para TODO el lote se revisa una sola vez: si falla, no se sube nada
    await this.acceso.exigir(usuario, dto.departamentoId, 'subir');
    const tipoDoc = await this.tipoPorCodigo(dto.tipo ?? 'OTR');
    if (tipoDoc.codigo === 'FAC') {
      throw new BadRequestException('Las Facturas Cliente se suben una por una: cada una necesita sus datos');
    }
    await this.acceso.exigirTipo(usuario, dto.departamentoId, tipoDoc.id);
    if (dto.carpetaId) await this.carpetaActivaDe(dto.carpetaId, dto.departamentoId);

    // 2. Uno por uno (no en paralelo): no satura la base de datos ni el almacenamiento
    const resultados: ResultadoArchivo[] = [];
    for (const archivo of archivos) {
      const nombre = nombreArchivo(archivo.originalname).slice(0, 255);
      try {
        const documento = await this.subir(
          archivo,
          { departamentoId: dto.departamentoId, carpetaId: dto.carpetaId, tipo: tipoDoc.codigo },
          usuario,
          { exigirObligatorios: false },
        );
        resultados.push({ nombre, estado: 'SUBIDO', documento });
      } catch (e) {
        if (e instanceof ConflictException) {
          resultados.push({ nombre, estado: 'REPETIDO', mensaje: 'Ya estaba en el departamento' });
        } else if (e instanceof HttpException && e.getStatus() < 500) {
          resultados.push({ nombre, estado: 'ERROR', mensaje: e.message });
        } else {
          throw e; // falla del servidor (base de datos, almacenamiento): se detiene y se avisa
        }
      }
    }
    return resultados;
  }

  // ---------- Listar y buscar ----------

  /** Los documentos de UNA carpeta (o de la raíz del departamento) */
  async listar(filtros: ListarDocumentosDto, usuario: UsuarioSesion) {
    const { departamentoId, carpetaId, pagina, porPagina } = filtros;
    await this.acceso.exigir(usuario, departamentoId, 'ver');
    if (carpetaId) await this.carpetaActivaDe(carpetaId, departamentoId);

    const consulta = this.consultaBase().andWhere('d.departamentoId = :departamentoId', { departamentoId });
    this.acceso.filtrarPorTipo(consulta, usuario); // solo los submódulos que tiene asignados
    this.acceso.filtrarPorAprobacion(consulta, usuario); // pendientes: solo quien lo subió y el jefe
    if (carpetaId) consulta.andWhere('d.carpetaId = :carpetaId', { carpetaId });
    else consulta.andWhere('d.carpetaId IS NULL');
    return this.paginar(consulta, pagina, porPagina);
  }

  /** Búsqueda en todos MIS departamentos (o en uno), con filtros */
  async buscar(filtros: BuscarDocumentosDto, usuario: UsuarioSesion) {
    const { q, departamentoId, formato, tipo, excluirTipo, modulo, desde, hasta, pagina, porPagina } = filtros;

    // Fechas: desde el inicio del sistema hasta hoy (el navegador se puede saltar, el backend no)
    const hoy = hoyHonduras();
    for (const fecha of [desde, hasta]) {
      if (fecha && (fecha < FECHA_INICIO || fecha > hoy)) {
        throw new BadRequestException(`Las fechas deben estar entre ${FECHA_INICIO} y ${hoy}`);
      }
    }
    if (desde && hasta && hasta < desde) {
      throw new BadRequestException('hasta no puede ser anterior a desde');
    }

    const consulta = this.consultaBase();
    this.acceso.filtrarPorTipo(consulta, usuario); // solo los submódulos que tiene asignados
    this.acceso.filtrarPorAprobacion(consulta, usuario); // pendientes: solo quien lo subió y el jefe

    // Departamentos: el elegido (si es mío) o todos los míos
    if (departamentoId) {
      await this.acceso.exigir(usuario, departamentoId, 'ver');
      consulta.andWhere('d.departamentoId = :departamentoId', { departamentoId });
    } else {
      const visibles = await this.acceso.departamentosVisibles(usuario);
      if (visibles !== null) {
        if (visibles.length === 0) return { datos: [], total: 0, pagina, porPagina, totalPaginas: 0 };
        consulta.andWhere('d.departamentoId IN (:...visibles)', { visibles });
      }
    }

    if (q) {
      const digitos = q.replace(/[\s-]/g, '');
      if (/^\d{14}$/.test(digitos)) {
        consulta.andWhere('d.rtn = :rtn', { rtn: digitos }); // RTN completo
      } else {
        // busca el texto DENTRO de cualquier dato del documento (desde 1 letra o numero)
        consulta.andWhere(
          new Brackets((o) => {
            const parte = `%${escaparLike(q.toLowerCase())}%`;
            o
              // datos del documento
              .where('lower(d.numeroDocumento) LIKE :parte', { parte })
              .orWhere('d.rtn LIKE :parte', { parte })
              .orWhere('lower(d.nombreTercero) LIKE :parte', { parte })
              .orWhere('lower(d.nombreOriginal) LIKE :parte', { parte })
              // facturas cliente
              .orWhere('lower(d.codigoCliente) LIKE :parte', { parte })
              .orWhere('lower(d.ordenCompra) LIKE :parte', { parte })
              // campos propios del submódulo (contrato, expediente…)
              .orWhere('EXISTS (SELECT 1 FROM jsonb_each_text(d.datos) e WHERE lower(e.value) LIKE :parte)', { parte })
              .orWhere('lower(d.vendedor) LIKE :parte', { parte })
              .orWhere('lower(d.tipoVenta) LIKE :parte', { parte })
              // donde esta y que es
              .orWhere('lower(dep.nombre) LIKE :parte', { parte })
              .orWhere('lower(c.nombre) LIKE :parte', { parte })
              .orWhere('lower(t.nombre) LIKE :parte', { parte })
              .orWhere(
                'EXISTS (SELECT 1 FROM modulos m WHERE m.id = t.modulo_id AND lower(m.nombre) LIKE :parte)',
                { parte },
              )
              // quien lo subio
              .orWhere('lower(CAST(d.subidoPor AS text)) LIKE :parte', { parte })
              // Fechas como se ven en pantalla (05/11/2026) y en formato 2026-11-05
              .orWhere("to_char(d.fecha_documento, 'DD/MM/YYYY') LIKE :parte", { parte })
              .orWhere("to_char(d.fecha_documento, 'YYYY-MM-DD') LIKE :parte", { parte })
              .orWhere(
                "to_char(d.subido_en AT TIME ZONE 'America/Tegucigalpa', 'DD/MM/YYYY') LIKE :parte",
                { parte },
              );
            // Solo numeros: tambien dentro del numero SIN guiones ("0000450" encuentra 000-001-01-00004501)
            if (/^\d+$/.test(digitos)) {
              o.orWhere(
                "regexp_replace(coalesce(d.numero_documento, ''), '[^0-9]', '', 'g') LIKE :digitos",
                { digitos: `%${digitos}%` },
              );
            }
          }),
        );
      }
    }
    if (formato) consulta.andWhere('d.mimeType IN (:...mimes)', { mimes: [...FORMATOS[formato]] });
    if (tipo) consulta.andWhere('t.codigo = :tipo', { tipo });
    if (excluirTipo) consulta.andWhere('t.codigo <> :excluirTipo', { excluirTipo });
    if (modulo) consulta.andWhere('t.moduloId = :modulo', { modulo }); // todos los submódulos del módulo
    if (filtros.tipoVenta) consulta.andWhere('d.tipoVenta = :tipoVenta', { tipoVenta: filtros.tipoVenta.toUpperCase() });
    if (desde) consulta.andWhere('d.subidoEn >= :desde', { desde: `${desde}T00:00:00-06:00` });
    if (hasta) consulta.andWhere('d.subidoEn <= :hasta', { hasta: `${hasta}T23:59:59.999-06:00` });

    return this.paginar(consulta, pagina, porPagina);
  }

  // ---------- Uno ----------

  async obtener(id: string, usuario: UsuarioSesion): Promise<DocumentoVista> {
    await this.conAcceso(id, usuario, 'ver');
    return this.vista(id);
  }

  async archivo(id: string, usuario: UsuarioSesion, permiso: 'ver' | 'descargar') {
    const documento = await this.conAcceso(id, usuario, permiso);
    const contenido = await this.storage.obtener(documento.objectKey);
    return { contenido, tipo: documento.mimeType, nombre: documento.nombreOriginal };
  }

  /**
   * Corregir número, RTN, tipo... con permiso y justificación:
   *  - jefe o ADMIN: edita directo, pero DEBE escribir la justificación
   *  - quien lo subió, mientras NO está aprobado (pendiente o rechazado): corrige directo
   *  - cualquier otro miembro: necesita una solicitud APROBADA por el jefe; se gasta en esta edición
   */
  async actualizar(id: string, dto: ActualizarDocumentoDto, usuario: UsuarioSesion): Promise<EdicionHecha> {
    const documento = await this.conAcceso(id, usuario, 'subir');
    await this.acceso.exigirNoHistorico(documento.departamentoId); // Datos históricos: no se edita, mueve ni borra

    // 1. ¿Con qué permiso edita? (antes de revisar los datos: sin permiso, 403 y nada más)
    const aprueba = await this.acceso.puedeAprobar(usuario, documento.departamentoId);
    const propioSinAprobar = documento.estadoAprobacion !== 'APROBADO' && documento.subidoPor === usuario.correo;
    const necesitaSolicitud = !aprueba && !propioSinAprobar;

    if (necesitaSolicitud) {
      const tienePermiso = await this.dataSource.getRepository(SolicitudEdicion).existsBy({
        documentoId: id,
        solicitadoPor: usuario.id,
        estado: 'APROBADA',
      });
      if (!tienePermiso) {
        throw new ForbiddenException(
          'Para editar este documento necesita permiso del jefe: solicítelo con una justificación',
        );
      }
  } else if (aprueba && !propioSinAprobar && !dto.justificacion) {
      throw new BadRequestException('Escriba la justificación de la edición (mínimo 10 caracteres)');
    }

    // 2. Los cambios
    const cambios: Partial<Documento> = {};
    if (dto.numeroDocumento !== undefined) cambios.numeroDocumento = dto.numeroDocumento;
    if (dto.rtn !== undefined) cambios.rtn = dto.rtn;
    if (dto.nombre !== undefined) cambios.nombreTercero = dto.nombre;
    if (dto.fechaDocumento !== undefined) cambios.fechaDocumento = dto.fechaDocumento;
    if (dto.codigoCliente !== undefined) cambios.codigoCliente = dto.codigoCliente;
    if (dto.vendedor !== undefined) cambios.vendedor = dto.vendedor;
    if (dto.tipoVenta !== undefined) cambios.tipoVenta = dto.tipoVenta.toUpperCase();
    if (dto.ordenCompra !== undefined) cambios.ordenCompra = dto.ordenCompra;
    let tipoFinal = documento.tipoDocumentoId;
    if (dto.tipo !== undefined) {
      tipoFinal = (await this.tipoPorCodigo(dto.tipo)).id;
      // no se puede pasar un documento a un submódulo que la persona no tiene
      await this.acceso.exigirTipo(usuario, documento.departamentoId, tipoFinal);
      cambios.tipoDocumentoId = tipoFinal;
    }
    if (Object.keys(cambios).length === 0 && dto.datos === undefined) {
      throw new BadRequestException('Envie al menos un campo para actualizar');
    }

    // si queda como factura cliente, revisa como quedaria (lo que ya tenia + los cambios)
    const tipo = await this.tipos.findOneBy({ id: tipoFinal });

    // campos propios: lo que ya tenía (solo los que existen en el submódulo final) + lo que cambia.
    // Un campo enviado vacío se borra.
    if (dto.datos !== undefined || dto.tipo !== undefined) {
      const definicion = tipo?.campos ?? [];
      const claves = new Set(definicion.map((c) => c.clave));
      const actuales = Object.fromEntries(Object.entries(documento.datos ?? {}).filter(([k]) => claves.has(k)));
      cambios.datos = validarDatos(definicion, { ...actuales, ...(dto.datos ?? {}) }, { exigirObligatorios: false });
    }
    if (tipo?.codigo === 'FAC') exigirDatosFacturaCliente({ ...documento, ...cambios });

    // 3. Guardar y gastar el permiso, todo o nada
    let justificacion = dto.justificacion ?? null;
    let solicitudId: string | null = null;
    await this.dataSource.transaction(async (tx) => {
      if (necesitaSolicitud) {
        // UPDATE ... WHERE estado = 'APROBADA': si llegan dos ediciones a la vez, solo una gana
        const r = await tx
          .createQueryBuilder()
          .update(SolicitudEdicion)
          .set({ estado: 'USADA', usadaEn: () => 'now()' })
          .where("documento_id = :id AND solicitado_por = :yo AND estado = 'APROBADA'", { id, yo: usuario.id })
          .returning(['id', 'justificacion'])
          .execute();
        const usada = (r.raw as { id: string; justificacion: string }[])[0];
        if (!usada) throw new ForbiddenException('El permiso de edición ya se usó: solicite otro');
        solicitudId = usada.id;
        justificacion = usada.justificacion;
      }
      await tx.update(Documento, { id: documento.id }, cambios);
    });

    return { documento: await this.vista(id), justificacion, solicitudId };
  }

  /** Mover a otra carpeta DEL MISMO departamento (null = raíz). Requiere permiso de subir. */
  async mover(id: string, carpetaId: string | null, usuario: UsuarioSesion) {
    const documento = await this.conAcceso(id, usuario, 'subir');
    await this.acceso.exigirNoHistorico(documento.departamentoId); // Datos históricos: no se edita, mueve ni borra
    if ((documento.carpetaId ?? null) === carpetaId) {
      throw new BadRequestException('El documento ya está en esa carpeta');
    }
    // 404 si la carpeta es de otro departamento o está en la papelera
    const destino = carpetaId ? await this.carpetaActivaDe(carpetaId, documento.departamentoId) : null;
    const origen = documento.carpetaId ? await this.carpetas.findOneBy({ id: documento.carpetaId }) : null;

    await this.documentos.update({ id }, { carpetaId });
    return {
      documento: await this.vista(id),
      de: origen?.nombre ?? '(raíz)',
      a: destino?.nombre ?? '(raíz)',
    };
  }

  // ---------- Por clasificar ----------

  /**
   * Documentos subidos como "Otro" a los que la lectura les reconoció otro tipo.
   * Solo de mis departamentos (sin Datos históricos, que no se edita) y con la sugerencia.
   */
  async porClasificar(filtros: PorClasificarDto, usuario: UsuarioSesion) {
    const { departamentoId, pagina, porPagina } = filtros;
    const consulta = this.consultaBase()
      .innerJoin(TipoDocumento, 'ts', 'ts.id = d.tipoSugeridoId')
      .addSelect('ts.codigo', 'tipoSugeridoCodigo')
      .addSelect('ts.nombre', 'tipoSugerido')
      .addSelect('d.motivoSugerencia', 'motivoSugerencia')
      .andWhere("t.codigo = 'OTR'")
      .andWhere('ts.activo')
      .andWhere('NOT dep.es_historico');
    this.acceso.filtrarPorTipo(consulta, usuario);
    this.acceso.filtrarPorAprobacion(consulta, usuario);
    if (departamentoId) {
      await this.acceso.exigir(usuario, departamentoId, 'ver');
      consulta.andWhere('d.departamentoId = :departamentoId', { departamentoId });
    } else {
      const visibles = await this.acceso.departamentosVisibles(usuario);
      if (visibles !== null) {
        if (visibles.length === 0) return { datos: [], total: 0, pagina, porPagina, totalPaginas: 0 };
        consulta.andWhere('d.departamentoId IN (:...visibles)', { visibles });
      }
    }
    return this.paginar(consulta, pagina, porPagina);
  }

  /**
   * Aceptar la sugerencia (o elegir otro tipo) de un documento que está como "Otro".
   * tipo = null: se descarta la sugerencia y queda como "Otro".
   * Requiere permiso de subir y acceso al tipo nuevo. Al cambiar de tipo se vuelve a leer,
   * para llenar los campos propios del tipo nuevo (sin pisar lo que ya tenga).
   */
  async clasificar(id: string, codigo: string | null, usuario: UsuarioSesion) {
    const documento = await this.conAcceso(id, usuario, 'subir');
    await this.acceso.exigirNoHistorico(documento.departamentoId); // Datos históricos: no se edita
    const actual = await this.tipos.findOneBy({ id: documento.tipoDocumentoId });
    if (actual?.codigo !== 'OTR') throw new ConflictException('Este documento ya tiene su tipo');

    if (codigo === null) {
      await this.documentos.update({ id }, { tipoSugeridoId: null, motivoSugerencia: null });
      return { documento: await this.vista(id), de: actual.nombre, a: null };
    }

    const nuevo = await this.tipoPorCodigo(codigo);
    if (nuevo.codigo === 'OTR') throw new BadRequestException('Elija un tipo distinto de "Otro"');
    await this.acceso.exigirTipo(usuario, documento.departamentoId, nuevo.id);
    // Facturas Cliente necesitan sus datos: se clasifican desde "Editar datos"
    if (nuevo.codigo === 'FAC') exigirDatosFacturaCliente({ ...documento });

    await this.documentos.update(
      { id },
      {
        tipoDocumentoId: nuevo.id,
        tipoSugeridoId: null,
        motivoSugerencia: null,
        // se vuelve a leer con los campos del tipo nuevo (los Excel no se leen)
        ...(documento.estadoLectura === 'NO_APLICA'
          ? {}
          : { estadoLectura: 'PENDIENTE' as const, intentosLectura: 0, lecturaIniciadaEn: null }),
      },
    );
    return { documento: await this.vista(id), de: actual.nombre, a: nuevo.nombre };
  }

  // ---------- Resumen (página de Inicio) ----------

  /**
   * Números para la página de Inicio, SOLO de mis departamentos (ADMIN: todos).
   * No devuelve texto leído de los documentos: solo conteos y los 5 más recientes.
   */
  async resumen(usuario: UsuarioSesion) {
    const visibles = await this.acceso.departamentosVisibles(usuario); // null = ADMIN (todos)
    const dias = ultimosDias(30);

    if (visibles !== null && visibles.length === 0) {
      return {
        total: 0, facturas: 0, esteMes: 0, mesAnterior: 0, porLeer: 0, conError: 0,
        porDia: dias.map((fecha) => ({ fecha, cantidad: 0 })),
        porTipo: [],
        recientes: [],
        usuarios: null,
      };
    }

    // Documentos activos de mis departamentos
    const base = () => {
      const q = this.documentos
        .createQueryBuilder('d')
        .innerJoin(TipoDocumento, 't', 't.id = d.tipoDocumentoId')
        .where('d.eliminadoEn IS NULL');
      if (visibles !== null) q.andWhere('d.departamentoId IN (:...visibles)', { visibles });
      this.acceso.filtrarPorAprobacion(q, usuario); // pendientes: solo quien lo subió y el jefe
      return this.acceso.filtrarPorTipo(q, usuario); // solo sus submódulos
    };

    // 1. Conteos, en UNA consulta (FILTER = "cuenta solo las filas que cumplen esto")
    const totales = await base()
      .select('CAST(count(*) AS int)', 'total')
      .addSelect("CAST(count(*) FILTER (WHERE t.codigo = 'FAC') AS int)", 'facturas')
      .addSelect(`CAST(count(*) FILTER (WHERE d.subido_en >= ${INICIO_MES}) AS int)`, 'esteMes')
      .addSelect(
        `CAST(count(*) FILTER (WHERE d.subido_en >= ${INICIO_MES} - interval '1 month' AND d.subido_en < ${INICIO_MES}) AS int)`,
        'mesAnterior',
      )
      .addSelect("CAST(count(*) FILTER (WHERE d.estado_lectura IN ('PENDIENTE', 'PROCESANDO')) AS int)", 'porLeer')
      .addSelect("CAST(count(*) FILTER (WHERE d.estado_lectura = 'ERROR') AS int)", 'conError')
      .getRawOne<{
        total: number; facturas: number; esteMes: number; mesAnterior: number; porLeer: number; conError: number;
      }>();

    // 2. Subidos por día (hora de Honduras), últimos 30 días
    const filasDia = await base()
      .select(`to_char(d.subido_en AT TIME ZONE '${ZONA}', 'YYYY-MM-DD')`, 'fecha')
      .addSelect('CAST(count(*) AS int)', 'cantidad')
      .andWhere(`d.subido_en >= now() - interval '31 days'`)
      .groupBy('fecha')
      .getRawMany<{ fecha: string; cantidad: number }>();
    const cantidadDe = new Map(filasDia.map((f) => [f.fecha, Number(f.cantidad)]));
    // los días sin documentos también aparecen, con 0
    const porDia = dias.map((fecha) => ({ fecha, cantidad: cantidadDe.get(fecha) ?? 0 }));

    // 3. Por tipo de documento (los 6 con más documentos)
    const porTipo = (
      await base()
        .select('t.nombre', 'tipo')
        .addSelect('CAST(count(*) AS int)', 'cantidad')
        .groupBy('t.nombre')
        .getRawMany<{ tipo: string; cantidad: number }>()
    )
      .map((f) => ({ tipo: f.tipo, cantidad: Number(f.cantidad) }))
      .sort((a, b) => b.cantidad - a.cantidad)
      .slice(0, 6);

    // 4. Los 5 subidos más recientemente
    const consultaRecientes = this.consultaBase();
    if (visibles !== null) consultaRecientes.andWhere('d.departamentoId IN (:...visibles)', { visibles });
    this.acceso.filtrarPorTipo(consultaRecientes, usuario);
    this.acceso.filtrarPorAprobacion(consultaRecientes, usuario);
    const recientes = (
      await consultaRecientes
        .orderBy('d.subidoEn', 'DESC')
        .addOrderBy('d.id', 'DESC')
        .limit(5)
        .getRawMany<DocumentoVista>()
    ).map((f) => ({ ...f, tamanoBytes: Number(f.tamanoBytes) }));

    return {
      total: Number(totales?.total ?? 0),
      facturas: Number(totales?.facturas ?? 0),
      esteMes: Number(totales?.esteMes ?? 0),
      mesAnterior: Number(totales?.mesAnterior ?? 0),
      porLeer: Number(totales?.porLeer ?? 0),
      conError: Number(totales?.conError ?? 0),
      porDia,
      porTipo,
      recientes,
      // solo ADMIN (su panel de Inicio): cuántas personas tienen cuenta. Nunca datos de las personas
      usuarios: usuario.rol === 'ADMIN' ? await this.contarUsuarios() : null,
    };
  }

  /** Usuarios registrados: activos y en total (los desactivados no pueden entrar) */
  private async contarUsuarios(): Promise<{ activos: number; total: number }> {
    const [fila] = (await this.dataSource.query(
      `SELECT CAST(count(*) FILTER (WHERE activo) AS int) AS activos, CAST(count(*) AS int) AS total FROM usuarios`,
    )) as { activos: number; total: number }[];
    return { activos: Number(fila?.activos ?? 0), total: Number(fila?.total ?? 0) };
  }

  /** tipos de venta que existen en MIS departamentos (para el filtro de Facturas Cliente) */
  async tiposVenta(usuario: UsuarioSesion): Promise<string[]> {
    const visibles = await this.acceso.departamentosVisibles(usuario);
    if (visibles !== null && visibles.length === 0) return [];
    const q = this.documentos
      .createQueryBuilder('d')
      .innerJoin(TipoDocumento, 't', 't.id = d.tipoDocumentoId')
      .select('DISTINCT d.tipoVenta', 'tipoVenta')
      .where('d.eliminadoEn IS NULL')
      .andWhere('d.tipoVenta IS NOT NULL');
    if (visibles !== null) q.andWhere('d.departamentoId IN (:...visibles)', { visibles });
    this.acceso.filtrarPorTipo(q, usuario);
    this.acceso.filtrarPorAprobacion(q, usuario);
    const filas = await q.orderBy('"tipoVenta"').getRawMany<{ tipoVenta: string }>();
    return filas.map((f) => f.tipoVenta);
  }

  // ---------- Papelera ----------

  async eliminar(id: string, usuario: UsuarioSesion): Promise<Documento> {
    const documento = await this.conAcceso(id, usuario, 'administrar');
    await this.acceso.exigirNoHistorico(documento.departamentoId); // Datos históricos: no se edita, mueve ni borra
    await this.documentos.update({ id }, { eliminadoEn: new Date(), eliminadoPor: usuario.id });
    return documento;
  }

  async restaurar(id: string): Promise<Documento> {
    const documento = await this.documentos.findOneBy({ id });
    if (!documento?.eliminadoEn) throw new NotFoundException('No está en la papelera');
    const limite = Date.now() - diasPapelera() * 24 * 60 * 60 * 1000;
    if (documento.eliminadoEn.getTime() < limite) {
      throw new NotFoundException(`Ya pasaron ${diasPapelera()} días en la papelera: no se puede restaurar`);
    }
    if (documento.carpetaId) {
      const carpeta = await this.carpetas.findOneBy({ id: documento.carpetaId });
      if (carpeta?.eliminadoEn) throw new ConflictException('Primero restaure su carpeta');
    }
    await this.documentos.update({ id }, { eliminadoEn: null, eliminadoPor: null });
    return documento;
  }

  /** Documentos borrados uno por uno (los borrados con su carpeta se restauran con ella) */
  async papelera(departamentoId?: string) {
    const filas: Record<string, unknown>[] = await this.dataSource.query(
      `SELECT d.id, d.nombre_original, d.departamento_id, dep.nombre AS departamento,
              c.nombre AS carpeta, d.eliminado_en, u.nombre AS eliminado_por
         FROM documentos d
         JOIN departamentos dep ON dep.id = d.departamento_id
         LEFT JOIN carpetas c ON c.id = d.carpeta_id
         LEFT JOIN usuarios u ON u.id = d.eliminado_por
        WHERE d.eliminado_en IS NOT NULL
          AND (c.id IS NULL OR c.eliminado_en IS DISTINCT FROM d.eliminado_en)
          AND ($1::uuid IS NULL OR d.departamento_id = $1)
          AND d.eliminado_en >= now() - make_interval(days => $2)
        ORDER BY d.eliminado_en DESC
        LIMIT 100`,
      [departamentoId ?? null, diasPapelera()],
    );
    return filas.map((f) => ({
      id: f.id,
      nombreOriginal: f.nombre_original,
      departamentoId: f.departamento_id,
      departamento: f.departamento,
      carpeta: f.carpeta,
      eliminadoEn: f.eliminado_en,
      eliminadoPor: f.eliminado_por,
    }));
  }

  // ---------- Ayudantes ----------

  /**
   * Documentos (las facturas son documentos de tipo FAC)
   * con los nombres de su departamento, carpeta y tipo. Nunca devuelve object_key ni sha256.
   */
  private consultaBase(): SelectQueryBuilder<Documento> {
    return this.documentos
      .createQueryBuilder('d')
      .innerJoin(Departamento, 'dep', 'dep.id = d.departamentoId')
      .innerJoin(TipoDocumento, 't', 't.id = d.tipoDocumentoId')
      .leftJoin(Carpeta, 'c', 'c.id = d.carpetaId')
      .select('d.id', 'id')
      .addSelect('d.nombreOriginal', 'nombreOriginal')
      .addSelect('d.mimeType', 'mimeType')
      .addSelect('d.tamanoBytes', 'tamanoBytes')
      .addSelect('t.nombre', 'tipo')
      .addSelect('t.codigo', 'tipoCodigo')
      .addSelect('d.numeroDocumento', 'numeroDocumento')
      .addSelect('d.rtn', 'rtn')
      .addSelect('d.nombreTercero', 'nombre')
      .addSelect("to_char(d.fecha_documento, 'YYYY-MM-DD')", 'fechaDocumento')
      .addSelect('d.codigoCliente', 'codigoCliente')
      .addSelect('d.vendedor', 'vendedor')
      .addSelect('d.tipoVenta', 'tipoVenta')
      .addSelect('d.ordenCompra', 'ordenCompra')
      .addSelect('d.datos', 'datos')
      .addSelect('d.origen', 'origen')
      .addSelect('d.estadoLectura', 'estadoLectura')
      .addSelect('d.departamentoId', 'departamentoId')
      .addSelect('dep.nombre', 'departamento')
      .addSelect('d.carpetaId', 'carpetaId')
      .addSelect('c.nombre', 'carpeta')
      .addSelect('d.subidoPor', 'subidoPor')
      .addSelect('d.subidoEn', 'subidoEn')
      .addSelect('d.estadoAprobacion', 'estadoAprobacion')
      .addSelect('d.motivoRechazo', 'motivoRechazo')
      .addSelect('d.revisadoEn', 'revisadoEn')
      .where('d.eliminadoEn IS NULL');
  }

  private async paginar(consulta: SelectQueryBuilder<Documento>, pagina: number, porPagina: number) {
    const total = await consulta.getCount();
    const filas = await consulta
      .orderBy('d.subidoEn', 'DESC')
      .addOrderBy('d.id', 'DESC')
      .offset((pagina - 1) * porPagina)
      .limit(porPagina)
      .getRawMany<DocumentoVista>();
    const datos = filas.map((f) => ({ ...f, tamanoBytes: Number(f.tamanoBytes) })); // bigint llega como texto
    return { datos, total, pagina, porPagina, totalPaginas: Math.ceil(total / porPagina) };
  }

  private async vista(id: string): Promise<DocumentoVista> {
    const fila = await this.consultaBase().andWhere('d.id = :id', { id }).getRawOne<DocumentoVista>();
    if (!fila) throw new NotFoundException('No encontrado');
    return { ...fila, tamanoBytes: Number(fila.tamanoBytes) };
  }

  /**
   * El documento (activo) y el permiso en SU departamento y en SU submódulo.
   * Mismo "No encontrado" si no existe, si es de otro departamento o de un submódulo que no tiene.
   */
  private async conAcceso(
    id: string,
    usuario: UsuarioSesion,
    permiso: 'ver' | 'subir' | 'descargar' | 'administrar',
  ): Promise<Documento> {
    const documento = await this.consultaBase()
      .select('d')
      .andWhere('d.id = :id', { id })
      .getOne();
    if (!documento) throw new NotFoundException('No encontrado');
    await this.acceso.exigir(usuario, documento.departamentoId, permiso);
    // un submódulo que no tiene asignado: el mismo "No encontrado" (no se revela que existe)
    if (!(await this.acceso.puedeUsarTipo(usuario, documento.departamentoId, documento.tipoDocumentoId))) {
      throw new NotFoundException('No encontrado');
    }
    // sin aprobar: solo quien lo subió y el jefe (los demás reciben el mismo "No encontrado")
    if (
      documento.estadoAprobacion !== 'APROBADO' &&
      documento.subidoPor !== usuario.correo &&
      !(await this.acceso.puedeAprobar(usuario, documento.departamentoId))
    ) {
      throw new NotFoundException('No encontrado');
    }
    return documento;
  }

  private async carpetaActivaDe(carpetaId: string, departamentoId: string): Promise<Carpeta> {
    const carpeta = await this.carpetas.findOneBy({ id: carpetaId, departamentoId, eliminadoEn: IsNull() });
    if (!carpeta) throw new NotFoundException('No encontrado');
    return carpeta;
  }

  private async tipoPorCodigo(codigo: string): Promise<TipoDocumento> {
    const tipo = await this.tipos.findOneBy({ codigo, activo: true });
    if (!tipo) throw new BadRequestException(`El tipo de documento ${codigo} no existe o está inactivo`);
    return tipo;
  }
}