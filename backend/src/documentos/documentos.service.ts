import { createHash, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, DataSource, IsNull, Repository, SelectQueryBuilder } from 'typeorm';
import type { UsuarioSesion } from '../auth/sesion-usuario';
import { Carpeta } from '../carpetas/carpeta.entity';
import { AccesoService } from '../departamentos/acceso.service';
import { Departamento } from '../departamentos/departamento.entity';
import { escaparLike } from '../comun/archivos';
import { StorageService } from '../storage/storage.service';
import { TipoDocumento } from '../tipos-documento/tipo-documento.entity';
import { Documento } from './documentos.entity';
import {
  ActualizarDocumentoDto,
  BuscarDocumentosDto,
  ListarDocumentosDto,
  SubirDocumentoDto,
} from './dto/documento.dto';
import { FORMATOS, MIME_XLS, MIME_XLSX, detectarTipoDocumento } from './tipos-archivo';

// el sistema empezo en 2026: no se buscan fechas anteriores (ni futuras)
export const FECHA_INICIO = '2026-01-01';
const hoyHonduras = () => new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString().slice(0, 10);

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
  estadoLectura: string;
  departamentoId: string;
  departamento: string;
  carpetaId: string | null;
  carpeta: string | null;
  subidoPor: string;
  subidoEn: Date;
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
  ): Promise<DocumentoVista> {
    // 1. permiso primero: quien no puede subir no debe averiguar nada mas
    await this.acceso.exigir(usuario, dto.departamentoId, 'subir');
    const departamento = await this.dataSource
      .getRepository(Departamento)
      .findOneBy({ id: dto.departamentoId, activo: true });
    if (!departamento) throw new NotFoundException('No encontrado');
    if (dto.carpetaId) await this.carpetaActivaDe(dto.carpetaId, dto.departamentoId);

    // 2. el archivo, por su CONTENIDO
    if (!archivo || archivo.size === 0) throw new BadRequestException('Falta el archivo');
    const tipo = detectarTipoDocumento(archivo.buffer);
    if (!tipo) {
      throw new BadRequestException('Solo se aceptan PDF, PNG, JPEG o Excel (.xlsx, .xls) sin macros');
    }

    // 3. duplicado dentro del mismo departamento (no se revela si esta en otro)
    const sha256 = createHash('sha256').update(archivo.buffer).digest('hex');
    if (await this.documentos.existsBy({ sha256, departamentoId: dto.departamentoId, eliminadoEn: IsNull() })) {
      throw new ConflictException('Este archivo ya está en el departamento');
    }

    const tipoDoc = await this.tipoPorCodigo(dto.tipo ?? 'OTR');

    // 4. guardar: fila + archivo, todo o nada
    const id = randomUUID();
    const hoy = new Date();
    const clave = `DOC/${hoy.getFullYear()}/${String(hoy.getMonth() + 1).padStart(2, '0')}/${id}.${tipo.ext}`;
    const esExcel = tipo.mime === MIME_XLSX || tipo.mime === MIME_XLS;

    await this.dataSource.transaction(async (tx) => {
      await tx.insert(Documento, {
        id,
        tipoDocumentoId: tipoDoc.id,
        departamentoId: dto.departamentoId,
        carpetaId: dto.carpetaId ?? null,
        objectKey: clave,
        nombreOriginal: archivo.originalname.slice(0, 255),
        mimeType: tipo.mime,
        tamanoBytes: archivo.size,
        sha256,
        subidoPor: usuario.correo,
        numeroDocumento: dto.numeroDocumento ?? null,
        rtn: dto.rtn ?? null,
        nombreTercero: dto.nombre ?? null,
        fechaDocumento: dto.fechaDocumento ?? null,
        // excel ya trae sus datos, PDF e imagenes esperan la lectura automatica (B7)
        estadoLectura: esExcel ? 'NO_APLICA' : 'PENDIENTE',
      });
      await this.storage.subir(clave, archivo.buffer, tipo.mime);
    });

    return this.vista(id);
  }

  // ---------- Listar y buscar ----------

  /** los documentos de UNA carpeta (o de la raiz del departamento) */
  async listar(filtros: ListarDocumentosDto, usuario: UsuarioSesion) {
    const { departamentoId, carpetaId, pagina, porPagina } = filtros;
    await this.acceso.exigir(usuario, departamentoId, 'ver');
    if (carpetaId) await this.carpetaActivaDe(carpetaId, departamentoId);

    const consulta = this.consultaBase().andWhere('d.departamentoId = :departamentoId', { departamentoId });
    if (carpetaId) consulta.andWhere('d.carpetaId = :carpetaId', { carpetaId });
    else consulta.andWhere('d.carpetaId IS NULL');
    return this.paginar(consulta, pagina, porPagina);
  }

  /** busqueda en todos MIS departamentos (o en uno), con filtros */
  async buscar(filtros: BuscarDocumentosDto, usuario: UsuarioSesion) {
    const { q, departamentoId, formato, tipo, excluirTipo, desde, hasta, pagina, porPagina } = filtros;
    // fechas: desde el inicio del sistema hasta hoy (el navegador se puede saltar, el backend no)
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

    // departamentos: el elegido (si es mio) o todos los mios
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
        consulta.andWhere('d.rtn = :rtn', { rtn: digitos }); // parece un RTN
      } else {
        consulta.andWhere(
          new Brackets((o) => {
            const parte = `%${escaparLike(q.toLowerCase())}%`;
            o.where('d.numeroDocumento ILIKE :inicio', { inicio: `${escaparLike(q)}%` })
              .orWhere('lower(d.nombreTercero) LIKE :parte', { parte })
              .orWhere('lower(d.nombreOriginal) LIKE :parte', { parte });
          }),
        );
      }
    }
    if (formato) consulta.andWhere('d.mimeType IN (:...mimes)', { mimes: [...FORMATOS[formato]] });
    if (tipo) consulta.andWhere('t.codigo = :tipo', { tipo });
    if (excluirTipo) consulta.andWhere('t.codigo <> :excluirTipo', { excluirTipo });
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

  /** corregir numero, rtn o tipo (por ejemplo, despues de la lectura automatica) */
  async actualizar(id: string, dto: ActualizarDocumentoDto, usuario: UsuarioSesion): Promise<DocumentoVista> {
    const documento = await this.conAcceso(id, usuario, 'subir');
    const cambios: Partial<Documento> = {};
    if (dto.numeroDocumento !== undefined) cambios.numeroDocumento = dto.numeroDocumento;
    if (dto.rtn !== undefined) cambios.rtn = dto.rtn;
    if (dto.nombre !== undefined) cambios.nombreTercero = dto.nombre;
    if (dto.fechaDocumento !== undefined) cambios.fechaDocumento = dto.fechaDocumento;
    if (dto.tipo !== undefined) cambios.tipoDocumentoId = (await this.tipoPorCodigo(dto.tipo)).id;
    if (Object.keys(cambios).length === 0) {
      throw new BadRequestException('Envíe al menos un campo: numeroDocumento, rtn, nombre, fechaDocumento o tipo');
    }
    await this.documentos.update({ id: documento.id }, cambios);
    return this.vista(id);
  }

  // ---------- Papelera ----------

  async eliminar(id: string, usuario: UsuarioSesion): Promise<Documento> {
    const documento = await this.conAcceso(id, usuario, 'administrar');
    await this.documentos.update({ id }, { eliminadoEn: new Date(), eliminadoPor: usuario.id });
    return documento;
  }

  async restaurar(id: string): Promise<Documento> {
    const documento = await this.documentos.findOneBy({ id });
    if (!documento?.eliminadoEn) throw new NotFoundException('No está en la papelera');
    if (documento.carpetaId) {
      const carpeta = await this.carpetas.findOneBy({ id: documento.carpetaId });
      if (carpeta?.eliminadoEn) throw new ConflictException('Primero restaure su carpeta');
    }
    await this.documentos.update({ id }, { eliminadoEn: null, eliminadoPor: null });
    return documento;
  }

  /** documentos borrados uno por uno (los borrados con su carpeta se restauran con ella) */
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
        ORDER BY d.eliminado_en DESC
        LIMIT 100`,
      [departamentoId ?? null],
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
   * documentos (las facturas son documentos de tipo FAC)
   * con los nombres de su departamento, carpeta y tipo, nunca devuelve object_key ni sha256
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
      .addSelect('d.estadoLectura', 'estadoLectura')
      .addSelect('d.departamentoId', 'departamentoId')
      .addSelect('dep.nombre', 'departamento')
      .addSelect('d.carpetaId', 'carpetaId')
      .addSelect('c.nombre', 'carpeta')
      .addSelect('d.subidoPor', 'subidoPor')
      .addSelect('d.subidoEn', 'subidoEn')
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
   * el documento (activo) y el permiso en SU departamento
   * mismo "No encontrado" si no existe o si es de otro departamento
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