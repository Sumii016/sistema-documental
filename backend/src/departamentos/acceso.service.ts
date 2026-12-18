import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository, type ObjectLiteral, type SelectQueryBuilder } from 'typeorm';
import type { UsuarioSesion } from '../auth/sesion-usuario';
import { type Permiso, tienePermiso } from './permisos';
import { UsuarioDepartamento } from './usuario-departamento.entity';

/** "otro": lo ven todos los miembros del departamento, sin asignarlo */
export const TIPO_PARA_TODOS = 'OTR';

/**
 * Departamentos donde una persona (no ADMIN) puede tener acceso:
 * activos y que NO sean "Datos históricos" (ese es solo del ADMIN).
 * Segunda capa: aunque alguien quedara como miembro del histórico, aquí no cuenta.
 */
const DEPARTAMENTO_USABLE = { activo: true, esHistorico: false };

/** Mensaje cuando se intenta editar, mover o borrar algo de "Datos históricos" */
export const SOLO_SUBIR_HISTORICO =
  'Datos históricos solo permite subir documentos y crear carpetas: no se edita, mueve ni borra nada';

/**
 * Condicion SQL: el usuario :accesoUsuarioId puede ver el submodulo del documento.
 * Espera los alias `d` (documentos) y `t` (tipos_documento).
 *  - "Otro" lo ve cualquiera que pertenezca al departamento (eso se revisa aparte)
 *  - el jefe ve los submódulos que el ADMIN asignó a su departamento
 *  - el miembro ve los que su jefe le marcó (siempre dentro de los del departamento)
 */
export const CONDICION_TIPO = `(t.codigo = '${TIPO_PARA_TODOS}' OR EXISTS (
  SELECT 1
    FROM usuario_departamentos ud
    JOIN departamento_tipos dt ON dt.departamento_id = ud.departamento_id
   WHERE ud.usuario_id = :accesoUsuarioId
     AND ud.departamento_id = d.departamento_id
     AND dt.tipo_documento_id = d.tipo_documento_id
     AND (ud.es_jefe OR EXISTS (
           SELECT 1 FROM miembro_tipos mt
            WHERE mt.usuario_id = ud.usuario_id
              AND mt.departamento_id = ud.departamento_id
              AND mt.tipo_documento_id = d.tipo_documento_id))
))`;

/**
 * Condicion SQL: el documento (alias `d`) se puede ver segun su aprobacion.
 *  - APROBADO: lo ve cualquiera que ya tenga acceso (departamento y submódulo)
 *  - PENDIENTE o RECHAZADO: solo quien lo subió, los jefes y quienes pueden aprobar en ESE departamento
 */
const CONDICION_APROBACION = `(d.estado_aprobacion = 'APROBADO'
  OR d.subido_por = :aprobacionCorreo
  OR EXISTS (
    SELECT 1 FROM usuario_departamentos uj
     WHERE uj.usuario_id = :aprobacionUsuarioId
       AND uj.departamento_id = d.departamento_id
       AND (uj.es_jefe OR uj.puede_aprobar)))`;

@Injectable()
export class AccesoService {
  constructor(
    @InjectRepository(UsuarioDepartamento)
    private readonly membresias: Repository<UsuarioDepartamento>,
    private readonly dataSource: DataSource,
  ) {}

  /** Ids de los departamentos que el usuario puede ver. null = todos (ADMIN). */
  async departamentosVisibles(usuario: UsuarioSesion): Promise<string[] | null> {
    if (usuario.rol === 'ADMIN') return null;
    const filas = await this.membresias.find({
      where: { usuarioId: usuario.id, departamento: DEPARTAMENTO_USABLE },
      relations: { departamento: true },
    });
    return filas.map((f) => f.departamentoId);
  }

  /**
   * lanza error si el usuario no puede hacer esa accion en ese departamento.
   * - No es del departamento -> 404 (ni siquiera se revela que existe)
   * - Es del departamento pero no tiene el permiso -> 403
   */
  async exigir(usuario: UsuarioSesion, departamentoId: string, permiso: Permiso): Promise<void> {
    if (usuario.rol === 'ADMIN') return;

    const membresia = await this.membresias.findOne({
      where: { usuarioId: usuario.id, departamentoId, departamento: DEPARTAMENTO_USABLE },
      relations: { departamento: true },
    });
    if (!membresia) {
      throw new NotFoundException('No encontrado');
    }
    if (!tienePermiso(membresia, permiso)) {
      throw new ForbiddenException('No tiene permiso para esta acción');
    }
  }

  /**
   * "Datos históricos" es un archivo: solo se suben documentos y se crean carpetas.
   * 403 si alguno de esos departamentos es el histórico (aplica también al ADMIN).
   */
  async exigirNoHistorico(...departamentoIds: string[]): Promise<void> {
    const ids = [...new Set(departamentoIds)];
    const filas: unknown[] = await this.dataSource.query(
      `SELECT 1 FROM departamentos WHERE id = ANY($1::uuid[]) AND es_historico`,
      [ids],
    );
    if (filas.length > 0) throw new ForbiddenException(SOLO_SUBIR_HISTORICO);
  }

  // ---------- Jefes y aprobaciones ----------

  /**
   * ¿Puede aprobar en ese departamento (activo)? Sin lanzar error
   * Si: ADMIN, el jefe y quien tiene el permiso "puede aprobar"
   */
  async puedeAprobar(usuario: UsuarioSesion, departamentoId: string): Promise<boolean> {
    if (usuario.rol === 'ADMIN') return true;
    const membresia = await this.membresias.findOne({
      where: { usuarioId: usuario.id, departamentoId, departamento: DEPARTAMENTO_USABLE },
      relations: { departamento: true },
    });
    return membresia ? tienePermiso(membresia, 'aprobar') : false;
  }

  /** Departamentos (activos) donde puede aprobar. null = todos (ADMIN). */
  async departamentosQueAprueba(usuario: UsuarioSesion): Promise<string[] | null> {
    if (usuario.rol === 'ADMIN') return null;
    const filas = await this.membresias.find({
      where: { usuarioId: usuario.id, departamento: DEPARTAMENTO_USABLE },
      relations: { departamento: true },
    });
    return filas.filter((f) => tienePermiso(f, 'aprobar')).map((f) => f.departamentoId);
  }

  /**
   * Agrega a una consulta de documentos (alias `d`) el filtro de aprobación:
   * los PENDIENTES o RECHAZADOS solo los ve quien los subió y quien puede aprobar ahí.
   */
  filtrarPorAprobacion<T extends ObjectLiteral>(consulta: SelectQueryBuilder<T>, usuario: UsuarioSesion): SelectQueryBuilder<T> {
    if (usuario.rol === 'ADMIN') return consulta;
    return consulta.andWhere(CONDICION_APROBACION, {
      aprobacionCorreo: usuario.correo,
      aprobacionUsuarioId: usuario.id,
    });
  }

  // ---------- Submódulos (tipos de documento) ----------

  /**
   * Agrega a una consulta de documentos (alias `d` y `t`) el filtro de submódulos.
   * Sin esto, alguien vería documentos de submódulos que no le asignaron.
   */
  filtrarPorTipo<T extends ObjectLiteral>(consulta: SelectQueryBuilder<T>, usuario: UsuarioSesion): SelectQueryBuilder<T> {
    if (usuario.rol === 'ADMIN') return consulta;
    return consulta.andWhere(CONDICION_TIPO, { accesoUsuarioId: usuario.id });
  }

  /** ¿Puede ver (o usar) ese submódulo en ese departamento? */
  async puedeUsarTipo(usuario: UsuarioSesion, departamentoId: string, tipoDocumentoId: number): Promise<boolean> {
    if (usuario.rol === 'ADMIN') return true;
    const sql = CONDICION_TIPO.replace(':accesoUsuarioId', '$1');
    const filas: unknown[] = await this.dataSource.query(
      `SELECT 1 FROM (SELECT $2::uuid AS departamento_id, $3::int AS tipo_documento_id) d
         JOIN tipos_documento t ON t.id = d.tipo_documento_id
        WHERE ${sql}`,
      [usuario.id, departamentoId, tipoDocumentoId],
    );
    return filas.length > 0;
  }

  /** 403 si no puede usar ese submódulo en ese departamento (al subir o cambiar el tipo) */
  async exigirTipo(usuario: UsuarioSesion, departamentoId: string, tipoDocumentoId: number): Promise<void> {
    if (!(await this.puedeUsarTipo(usuario, departamentoId, tipoDocumentoId))) {
      throw new ForbiddenException('No tiene acceso a ese submódulo en este departamento');
    }
  }

  /**
   * Submódulos que ve en CADA uno de sus departamentos (sin contar "Otro").
   * null = todos (ADMIN). Sirve para el menú y para el formulario de Subir.
   */
  async tiposPorDepartamento(usuario: UsuarioSesion): Promise<Map<string, number[]> | null> {
    if (usuario.rol === 'ADMIN') return null;
    const filas: { departamento_id: string; tipo_documento_id: number }[] = await this.dataSource.query(
      `SELECT dt.departamento_id, dt.tipo_documento_id
         FROM usuario_departamentos ud
         JOIN departamentos dep      ON dep.id = ud.departamento_id AND dep.activo AND NOT dep.es_historico
         JOIN departamento_tipos dt  ON dt.departamento_id = ud.departamento_id
        WHERE ud.usuario_id = $1
          AND (ud.es_jefe OR EXISTS (
                SELECT 1 FROM miembro_tipos mt
                 WHERE mt.usuario_id = ud.usuario_id
                   AND mt.departamento_id = ud.departamento_id
                   AND mt.tipo_documento_id = dt.tipo_documento_id))`,
      [usuario.id],
    );
    const mapa = new Map<string, number[]>();
    for (const f of filas) {
      const lista = mapa.get(f.departamento_id) ?? [];
      lista.push(Number(f.tipo_documento_id));
      mapa.set(f.departamento_id, lista);
    }
    return mapa;
  }

  /** Submódulos que ve en ALGÚN departamento (para el menú). null = todos (ADMIN). */
  async tiposVisibles(usuario: UsuarioSesion): Promise<number[] | null> {
    const mapa = await this.tiposPorDepartamento(usuario);
    if (mapa === null) return null;
    return [...new Set([...mapa.values()].flat())];
  }
}