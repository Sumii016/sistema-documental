import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, QueryFailedError, Repository } from 'typeorm';
import type { UsuarioSesion } from '../auth/sesion-usuario';
import { AccesoService, TIPO_PARA_TODOS } from '../departamentos/acceso.service';
import { Documento } from './documentos.entity';
import { SolicitudEdicion } from './solicitud-edicion.entity';

/** Lo mínimo que se necesita de una fila de la bandeja para filtrar por submódulo */
export interface FilaConTipo {
  departamentoId: string;
  tipoCodigo: string;
  tipoDocumentoId: number;
}

/** Lo que el controlador necesita para la auditoría */
export interface Revision {
  id: string;
  documentoId: string;
  nombre: string;
  departamentoId: string;
}

/**
 * Aprobaciones (las hace el jefe, quien tiene el permiso "puede aprobar" o ADMIN):
 *  - documentos subidos por miembros (PENDIENTE -> APROBADO o RECHAZADO con motivo)
 *  - solicitudes de edición con justificación (PENDIENTE -> APROBADA o RECHAZADA con motivo)
 *
 * Cada cambio de estado es un UPDATE condicionado ("WHERE estado = 'PENDIENTE'"):
 * si dos personas revisan lo mismo a la vez, solo una gana y la otra recibe 409.
 */
@Injectable()
export class AprobacionesService {
  constructor(
    @InjectRepository(Documento)
    private readonly documentos: Repository<Documento>,
    @InjectRepository(SolicitudEdicion)
    private readonly solicitudes: Repository<SolicitudEdicion>,
    private readonly dataSource: DataSource,
    private readonly acceso: AccesoService,
  ) {}

  // ---------- Bandeja de quien aprueba ----------

  /** Departamentos a revisar: el elegido (si apruebo ahí) o todos donde apruebo. null = todos (ADMIN) */
  private async deptosARevisar(usuario: UsuarioSesion, departamentoId?: string): Promise<string[] | null> {
    if (departamentoId) {
      await this.acceso.exigir(usuario, departamentoId, 'aprobar'); // 404 ajeno, 403 si no puede aprobar
      return [departamentoId];
    }
    return this.acceso.departamentosQueAprueba(usuario);
  }

  /** Documentos y solicitudes que esperan MI revisión */
  async pendientes(usuario: UsuarioSesion, departamentoId?: string) {
    const deptos = await this.deptosARevisar(usuario, departamentoId);
    if (deptos !== null && deptos.length === 0) return { documentos: [], solicitudes: [] };

    const documentos: FilaConTipo[] = await this.dataSource.query(
      `SELECT d.id, d.nombre_original AS "nombreOriginal", d.mime_type AS "mimeType",
              t.nombre AS tipo, t.codigo AS "tipoCodigo", d.numero_documento AS "numeroDocumento",
              d.tipo_documento_id AS "tipoDocumentoId",
              d.departamento_id AS "departamentoId", dep.nombre AS departamento,
              c.nombre AS carpeta, d.subido_por AS "subidoPor", u.nombre AS "subidoPorNombre",
              d.subido_en AS "subidoEn"
         FROM documentos d
         JOIN departamentos dep  ON dep.id = d.departamento_id AND dep.activo
         JOIN tipos_documento t  ON t.id = d.tipo_documento_id
         LEFT JOIN carpetas c    ON c.id = d.carpeta_id
         LEFT JOIN usuarios u    ON u.correo = d.subido_por
        WHERE d.eliminado_en IS NULL
          AND d.estado_aprobacion = 'PENDIENTE'
          AND ($1::uuid[] IS NULL OR d.departamento_id = ANY($1::uuid[]))
        ORDER BY d.subido_en
        LIMIT 200`,
      [deptos],
    );

    const solicitudes: FilaConTipo[] = await this.dataSource.query(
      `SELECT s.id, s.documento_id AS "documentoId", d.nombre_original AS "nombreOriginal",
              t.nombre AS tipo, t.codigo AS "tipoCodigo", d.tipo_documento_id AS "tipoDocumentoId",
              s.departamento_id AS "departamentoId", dep.nombre AS departamento,
              u.nombre AS "solicitadoPorNombre", u.correo AS "solicitadoPor",
              s.justificacion, s.creado_en AS "creadoEn"
         FROM solicitudes_edicion s
         JOIN documentos d       ON d.id = s.documento_id AND d.eliminado_en IS NULL
         JOIN departamentos dep  ON dep.id = s.departamento_id AND dep.activo
         JOIN tipos_documento t  ON t.id = d.tipo_documento_id
         JOIN usuarios u         ON u.id = s.solicitado_por
        WHERE s.estado = 'PENDIENTE'
          AND ($1::uuid[] IS NULL OR s.departamento_id = ANY($1::uuid[]))
        ORDER BY s.creado_en
        LIMIT 200`,
      [deptos],
    );

    // Solo los submódulos que la persona ve (el jefe ve todos los de su departamento; "Otro", todos)
    const verTipo = await this.filtroDeTipos(usuario);
    return { documentos: documentos.filter(verTipo), solicitudes: solicitudes.filter(verTipo) };
  }

  /** Función que dice si la persona ve ese submódulo en ese departamento (ADMIN: todos) */
  private async filtroDeTipos(usuario: UsuarioSesion): Promise<(f: FilaConTipo) => boolean> {
    const mapa = await this.acceso.tiposPorDepartamento(usuario); // null = ADMIN
    if (mapa === null) return () => true;
    return (f) =>
      f.tipoCodigo === TIPO_PARA_TODOS || (mapa.get(f.departamentoId) ?? []).includes(Number(f.tipoDocumentoId));
  }

  /** Cuántas cosas esperan mi revisión (para el número en el menú). 0 si no apruebo en ningún lado */
  async conteo(usuario: UsuarioSesion) {
    // misma lista que la bandeja (con el filtro de submódulos), así el número siempre coincide
    const { documentos, solicitudes } = await this.pendientes(usuario);
    return { documentos: documentos.length, solicitudes: solicitudes.length, total: documentos.length + solicitudes.length };
  }

  // ---------- Lo mío (quien sube o pide permiso) ----------

  /** Mis documentos sin aprobar (con el motivo si se rechazaron) y mis últimas solicitudes */
  async mias(usuario: UsuarioSesion) {
    const documentos: unknown[] = await this.dataSource.query(
      `SELECT d.id, d.nombre_original AS "nombreOriginal", dep.nombre AS departamento,
              d.departamento_id AS "departamentoId", d.estado_aprobacion AS "estadoAprobacion",
              d.motivo_rechazo AS "motivoRechazo", d.subido_en AS "subidoEn", d.revisado_en AS "revisadoEn"
         FROM documentos d
         JOIN departamentos dep ON dep.id = d.departamento_id AND dep.activo
        WHERE d.subido_por = $1
          AND d.eliminado_en IS NULL
          AND d.estado_aprobacion <> 'APROBADO'
        ORDER BY d.subido_en DESC
        LIMIT 100`,
      [usuario.correo],
    );
    const solicitudes: unknown[] = await this.dataSource.query(
      `SELECT s.id, s.documento_id AS "documentoId", d.nombre_original AS "nombreOriginal",
              dep.nombre AS departamento, s.justificacion, s.estado,
              s.motivo_rechazo AS "motivoRechazo", s.creado_en AS "creadoEn", s.revisado_en AS "revisadoEn"
         FROM solicitudes_edicion s
         JOIN documentos d      ON d.id = s.documento_id AND d.eliminado_en IS NULL
         JOIN departamentos dep ON dep.id = s.departamento_id
        WHERE s.solicitado_por = $1
        ORDER BY s.creado_en DESC
        LIMIT 50`,
      [usuario.id],
    );
    return { documentos, solicitudes };
  }

  // ---------- Documentos: aprobar, rechazar, reenviar ----------

  async aprobarDocumento(id: string, usuario: UsuarioSesion): Promise<Revision> {
    const documento = await this.documentoParaRevisar(id, usuario);
    await this.cambiarEstadoDocumento(id, 'PENDIENTE', {
      estadoAprobacion: 'APROBADO',
      revisadoPor: usuario.id,
      revisadoEn: new Date(),
      motivoRechazo: null,
    });
    return this.revision(documento);
  }

  async rechazarDocumento(id: string, motivo: string, usuario: UsuarioSesion): Promise<Revision> {
    const documento = await this.documentoParaRevisar(id, usuario);
    await this.cambiarEstadoDocumento(id, 'PENDIENTE', {
      estadoAprobacion: 'RECHAZADO',
      revisadoPor: usuario.id,
      revisadoEn: new Date(),
      motivoRechazo: motivo,
    });
    return this.revision(documento);
  }

  /** Quien lo subió lo corrige y lo vuelve a mandar al jefe */
  async reenviarDocumento(id: string, usuario: UsuarioSesion): Promise<Revision> {
    const documento = await this.documentos.findOneBy({ id, eliminadoEn: IsNull() });
    // solo quien lo subió; a los demás ni se les dice que existe
    if (!documento || documento.subidoPor !== usuario.correo) throw new NotFoundException('No encontrado');
    await this.acceso.exigir(usuario, documento.departamentoId, 'subir'); // sigue siendo miembro con permiso
    await this.cambiarEstadoDocumento(id, 'RECHAZADO', {
      estadoAprobacion: 'PENDIENTE',
      revisadoPor: null,
      revisadoEn: null,
      motivoRechazo: null,
    });
    return this.revision(documento);
  }

  // ---------- Solicitudes de edición ----------

  async solicitarEdicion(documentoId: string, justificacion: string, usuario: UsuarioSesion): Promise<Revision> {
    const documento = await this.documentos.findOneBy({ id: documentoId, eliminadoEn: IsNull() });
    if (!documento) throw new NotFoundException('No encontrado');
    await this.acceso.exigir(usuario, documento.departamentoId, 'subir'); // 404 ajeno, 403 sin permiso de subir
    if (!(await this.acceso.puedeUsarTipo(usuario, documento.departamentoId, documento.tipoDocumentoId))) {
      throw new NotFoundException('No encontrado');
    }
    if (documento.estadoAprobacion !== 'APROBADO') {
      // sin aprobar, solo quien lo subió lo ve, y ese lo corrige directo
      throw new BadRequestException('El documento aún no está aprobado: quien lo subió puede corregirlo directamente');
    }
    if (await this.acceso.puedeAprobar(usuario, documento.departamentoId)) {
      throw new BadRequestException('Usted puede editar directamente, solo escribiendo la justificación');
    }

    try {
      const solicitud = await this.solicitudes.save(
        this.solicitudes.create({
          documentoId,
          departamentoId: documento.departamentoId,
          solicitadoPor: usuario.id,
          justificacion,
        }),
      );
      return { id: solicitud.id, documentoId, nombre: documento.nombreOriginal, departamentoId: documento.departamentoId };
    } catch (error) {
      // índice único uq_solicitud_abierta: ya tiene una pendiente o aprobada sin usar
      if (error instanceof QueryFailedError && (error.driverError as { code?: string }).code === '23505') {
        throw new ConflictException('Ya tiene una solicitud abierta para este documento');
      }
      throw error;
    }
  }

  /** Mi última solicitud para ese documento y si puedo editar sin pedir permiso */
  async estadoEdicion(documentoId: string, usuario: UsuarioSesion) {
    const documento = await this.documentos.findOneBy({ id: documentoId, eliminadoEn: IsNull() });
    if (!documento) throw new NotFoundException('No encontrado');
    await this.acceso.exigir(usuario, documento.departamentoId, 'ver');

    const aprueba = await this.acceso.puedeAprobar(usuario, documento.departamentoId);
    const propioSinAprobar = documento.estadoAprobacion !== 'APROBADO' && documento.subidoPor === usuario.correo;
    if (!aprueba && !propioSinAprobar && documento.estadoAprobacion !== 'APROBADO') {
      throw new NotFoundException('No encontrado'); // pendiente ajeno: no existe para él
    }
    const ultima = await this.solicitudes.findOne({
      where: { documentoId, solicitadoPor: usuario.id },
      order: { creadoEn: 'DESC' },
    });
    return {
      // quien puede aprobar: edita directo (con justificación). Quien lo subió: directo mientras no esté aprobado
      edicionDirecta: aprueba || propioSinAprobar,
      justificacionObligatoria: aprueba && !propioSinAprobar,
      solicitud: ultima
        ? {
            id: ultima.id,
            estado: ultima.estado,
            justificacion: ultima.justificacion,
            motivoRechazo: ultima.motivoRechazo,
            creadoEn: ultima.creadoEn,
            revisadoEn: ultima.revisadoEn,
          }
        : null,
    };
  }

  async aprobarSolicitud(id: string, usuario: UsuarioSesion): Promise<Revision> {
    const solicitud = await this.solicitudParaRevisar(id, usuario);
    await this.cambiarEstadoSolicitud(id, {
      estado: 'APROBADA',
      revisadoPor: usuario.id,
      revisadoEn: new Date(),
    });
    return solicitud;
  }

  async rechazarSolicitud(id: string, motivo: string, usuario: UsuarioSesion): Promise<Revision> {
    const solicitud = await this.solicitudParaRevisar(id, usuario);
    await this.cambiarEstadoSolicitud(id, {
      estado: 'RECHAZADA',
      revisadoPor: usuario.id,
      revisadoEn: new Date(),
      motivoRechazo: motivo,
    });
    return solicitud;
  }

  // ---------- Ayudantes ----------

  /** El documento, si puedo aprobar en SU departamento y veo su submódulo */
  private async documentoParaRevisar(id: string, usuario: UsuarioSesion): Promise<Documento> {
    const documento = await this.documentos.findOneBy({ id, eliminadoEn: IsNull() });
    if (!documento) throw new NotFoundException('No encontrado');
    await this.acceso.exigir(usuario, documento.departamentoId, 'aprobar'); // 404 ajeno, 403 si no puede aprobar
    await this.exigirSubmodulo(usuario, documento);
    return documento;
  }

  /** Un submódulo que no tiene asignado: "No encontrado" (no se revela que existe) */
  private async exigirSubmodulo(usuario: UsuarioSesion, documento: Documento): Promise<void> {
    if (!(await this.acceso.puedeUsarTipo(usuario, documento.departamentoId, documento.tipoDocumentoId))) {
      throw new NotFoundException('No encontrado');
    }
  }

  private async solicitudParaRevisar(id: string, usuario: UsuarioSesion): Promise<Revision> {
    const solicitud = await this.solicitudes.findOneBy({ id });
    if (!solicitud) throw new NotFoundException('No encontrado');
    await this.acceso.exigir(usuario, solicitud.departamentoId, 'aprobar');
    if (solicitud.solicitadoPor === usuario.id) {
      throw new ForbiddenException('No puede aprobar su propia solicitud'); // nadie se revisa a sí mismo
    }
    const documento = await this.documentos.findOneBy({ id: solicitud.documentoId, eliminadoEn: IsNull() });
    if (!documento) throw new NotFoundException('No encontrado');
    await this.exigirSubmodulo(usuario, documento);
    return {
      id,
      documentoId: documento.id,
      nombre: documento.nombreOriginal,
      departamentoId: documento.departamentoId,
    };
  }

  /** UPDATE condicionado: solo pasa si el documento sigue en el estado esperado */
  private async cambiarEstadoDocumento(id: string, desde: 'PENDIENTE' | 'RECHAZADO', cambios: Partial<Documento>) {
    const r = await this.documentos.update({ id, estadoAprobacion: desde, eliminadoEn: IsNull() }, cambios);
    if (!r.affected) {
      throw new ConflictException(
        desde === 'PENDIENTE' ? 'Este documento ya fue revisado' : 'Solo se reenvía un documento rechazado',
      );
    }
  }

  private async cambiarEstadoSolicitud(id: string, cambios: Partial<SolicitudEdicion>) {
    const r = await this.solicitudes.update({ id, estado: 'PENDIENTE' }, cambios);
    if (!r.affected) throw new ConflictException('Esta solicitud ya fue revisada');
  }

  private revision(documento: Documento): Revision {
    return {
      id: documento.id,
      documentoId: documento.id,
      nombre: documento.nombreOriginal,
      departamentoId: documento.departamentoId,
    };
  }
}