import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, ILike, In, Not, QueryFailedError, Repository, type EntityManager } from 'typeorm';
import type { UsuarioSesion } from '../auth/sesion-usuario';
import { escaparLike } from '../comun/archivos';
import { Usuario } from '../usuarios/usuario.entity';
import { AccesoService } from './acceso.service';
import { Departamento } from './departamento.entity';
import { ActualizarDepartamentoDto } from './dto/actualizar-departamento.dto';
import { CrearDepartamentoDto } from './dto/crear-departamento.dto';
import { AgregarMiembroDto, PermisosMiembroDto } from './dto/permisos-miembro.dto';
import { tienePermiso } from './permisos';
import { UsuarioDepartamento } from './usuario-departamento.entity';

// 23505 = violacion de UNIQUE (nombre repetido, persona ya asignada)
const esDuplicado = (e: unknown) =>
  e instanceof QueryFailedError &&
  (e.driverError as { code?: string }).code === '23505';

export interface MiDepartamento {
  id: string;
  nombre: string;
  esJefe: boolean;
  puedeSubir: boolean;
  puedeDescargar: boolean;
  puedeCrearCarpetas: boolean;
  puedeAprobar: boolean; // jefe o con el permiso "puede aprobar"
  esHistorico: boolean; // "Datos históricos": solo ADMIN
  /** submódulos que ve en este departamento (sin contar "Otro"). null = todos (ADMIN) */
  tipoIds: number[] | null;
}

/** un submódulo asignado a un departamento */
export interface TipoDelDepartamento {
  id: number;
  codigo: string;
  nombre: string;
  activo: boolean;
  modulo: string | null;
}

export interface Miembro {
  usuarioId: string;
  nombre: string;
  correo: string;
  activo: boolean;
  esJefe: boolean;
  puedeSubir: boolean;
  puedeDescargar: boolean;
  puedeCrearCarpetas: boolean;
  puedeAprobar: boolean;
  /** submódulos que su jefe le asignó (el jefe ve todos los del departamento) */
  tipoIds: number[];
  asignadoEn: Date;
}

@Injectable()
export class DepartamentosService {
  constructor(
    @InjectRepository(Departamento)
    private readonly departamentos: Repository<Departamento>,
    @InjectRepository(UsuarioDepartamento)
    private readonly membresias: Repository<UsuarioDepartamento>,
    @InjectRepository(Usuario)
    private readonly usuarios: Repository<Usuario>,
    private readonly acceso: AccesoService,
    private readonly dataSource: DataSource,
  ) {}

  // ---------- Departamentos (solo ADMIN) ----------

  listar(): Promise<Departamento[]> {
    return this.departamentos.find({ order: { nombre: 'ASC' } });
  }

  async obtener(id: string): Promise<Departamento> {
    const departamento = await this.departamentos.findOneBy({ id });
    if (!departamento) throw new NotFoundException('No encontrado');
    return departamento;
  }

  async crear(dto: CrearDepartamentoDto): Promise<Departamento> {
    try {
      return await this.departamentos.save(
        this.departamentos.create({ nombre: dto.nombre }),
      );
    } catch (e) {
      if (esDuplicado(e)) throw new ConflictException('Ya existe un departamento con ese nombre');
      throw e;
    }
  }

  async actualizar(id: string, dto: ActualizarDepartamentoDto): Promise<Departamento> {
    if (dto.nombre === undefined && dto.activo === undefined) {
      throw new BadRequestException('Envíe al menos un campo: nombre o activo');
    }
    const departamento = await this.obtener(id);
    if (dto.nombre !== undefined) departamento.nombre = dto.nombre;
    if (dto.activo !== undefined) departamento.activo = dto.activo;
    try {
      return await this.departamentos.save(departamento);
    } catch (e) {
      if (esDuplicado(e)) throw new ConflictException('Ya existe un departamento con ese nombre');
      throw e;
    }
  }

  // ---------- Mis departamentos (todos) ----------

  /** para el menu: mis departamentos activos y lo que puedo hacer en cada uno */
  async mios(usuario: UsuarioSesion): Promise<MiDepartamento[]> {
    if (usuario.rol === 'ADMIN') {
      const todos = await this.departamentos.find({
        where: { activo: true },
        order: { nombre: 'ASC' },
      });
      // en "Datos históricos" el ADMIN solo sube y crea carpetas: sin Equipo, sin editar, mover ni borrar
      return todos.map((d) => ({
        id: d.id,
        nombre: d.nombre,
        esJefe: !d.esHistorico,
        puedeSubir: true,
        puedeDescargar: true,
        puedeCrearCarpetas: true,
        puedeAprobar: !d.esHistorico,
        esHistorico: d.esHistorico,
        tipoIds: null,
      }));
    }
    const tipos = (await this.acceso.tiposPorDepartamento(usuario)) ?? new Map<string, number[]>();
    const filas = await this.membresias.find({
      // el histórico nunca sale aquí: es solo del ADMIN
      where: { usuarioId: usuario.id, departamento: { activo: true, esHistorico: false } },
      relations: { departamento: true },
      order: { departamento: { nombre: 'ASC' } },
    });
    // se usa la MISMA regla que el backend aplica al revisar permisos
    return filas.map((m) => ({
      id: m.departamentoId,
      nombre: m.departamento!.nombre,
      esJefe: m.esJefe,
      puedeSubir: tienePermiso(m, 'subir'),
      puedeDescargar: tienePermiso(m, 'descargar'),
      puedeCrearCarpetas: tienePermiso(m, 'crearCarpetas'),
      puedeAprobar: tienePermiso(m, 'aprobar'),
      esHistorico: false, // nadie es miembro del histórico
      tipoIds: tipos.get(m.departamentoId) ?? [],
    }));
  }

  // ---------- Miembros (ADMIN o jefe del departamento) ----------

  async miembros(departamentoId: string, actual: UsuarioSesion): Promise<Miembro[]> {
    await this.exigirAdministrar(actual, departamentoId);
    const filas = await this.membresias.find({
      where: { departamentoId },
      relations: { usuario: true },
      order: { esJefe: 'DESC', usuario: { nombre: 'ASC' } },
    });
    const asignados: { usuario_id: string; tipo_documento_id: number }[] = await this.dataSource.query(
      `SELECT usuario_id, tipo_documento_id FROM miembro_tipos WHERE departamento_id = $1`,
      [departamentoId],
    );
    return filas.map((m) =>
      aMiembro(
        m,
        asignados.filter((a) => a.usuario_id === m.usuarioId).map((a) => Number(a.tipo_documento_id)),
      ),
    );
  }

  /** Usuarios activos que todavía NO son del departamento (para agregarlos) */
  async candidatos(departamentoId: string, q: string, actual: UsuarioSesion) {
    await this.exigirAdministrar(actual, departamentoId);

    const actuales = await this.membresias.find({
      where: { departamentoId },
      select: { usuarioId: true, departamentoId: true },
    });
    const ids = actuales.map((m) => m.usuarioId);
    const base = { activo: true, ...(ids.length > 0 ? { id: Not(In(ids)) } : {}) };
    const patron = `%${escaparLike(q)}%`;

    // solo nombre y correo: el jefe no necesita ver mas datos de otras personas
    return this.usuarios.find({
      where: [
        { ...base, nombre: ILike(patron) },
        { ...base, correo: ILike(patron) },
      ],
      select: { id: true, nombre: true, correo: true },
      order: { nombre: 'ASC' },
      take: 20,
    });
  }

  async agregar(
    departamentoId: string,
    dto: AgregarMiembroDto,
    actual: UsuarioSesion,
  ): Promise<Miembro> {
    await this.exigirAdministrar(actual, departamentoId);
    const departamento = await this.obtener(departamentoId);
    if (departamento.esHistorico) {
      throw new BadRequestException('Datos históricos es solo del administrador: no se le agregan personas');
    }
    if (dto.esJefe !== undefined && actual.rol !== 'ADMIN') {
      throw new ForbiddenException('Solo un administrador puede nombrar jefes');
    }
    const usuario = await this.usuarios.findOneBy({ id: dto.usuarioId, activo: true });
    if (!usuario) throw new NotFoundException('El usuario no existe o está desactivado');
    if (dto.tipoIds) await this.exigirTiposDelDepartamento(departamentoId, dto.tipoIds);

    try {
      await this.membresias.insert({
        departamentoId,
        usuarioId: dto.usuarioId,
        esJefe: dto.esJefe ?? false,
        puedeSubir: dto.puedeSubir ?? true,
        puedeDescargar: dto.puedeDescargar ?? true,
        puedeCrearCarpetas: dto.puedeCrearCarpetas ?? false,
        puedeAprobar: dto.puedeAprobar ?? false,
      });
    } catch (e) {
      if (esDuplicado(e)) throw new ConflictException('La persona ya pertenece a este departamento');
      throw e;
    }
    if (dto.tipoIds) {
      await this.dataSource.transaction((tx) => reemplazarTiposMiembro(tx, departamentoId, dto.usuarioId, dto.tipoIds!));
    }
    return this.obtenerMiembro(departamentoId, dto.usuarioId);
  }

  async actualizarMiembro(
    departamentoId: string,
    usuarioId: string,
    dto: PermisosMiembroDto,
    actual: UsuarioSesion,
  ): Promise<Miembro> {
    await this.exigirAdministrar(actual, departamentoId);

    const cambios: Partial<UsuarioDepartamento> = {};
    if (dto.esJefe !== undefined) cambios.esJefe = dto.esJefe;
    if (dto.puedeSubir !== undefined) cambios.puedeSubir = dto.puedeSubir;
    if (dto.puedeDescargar !== undefined) cambios.puedeDescargar = dto.puedeDescargar;
    if (dto.puedeCrearCarpetas !== undefined) cambios.puedeCrearCarpetas = dto.puedeCrearCarpetas;
    if (dto.puedeAprobar !== undefined) cambios.puedeAprobar = dto.puedeAprobar;
    if (Object.keys(cambios).length === 0 && dto.tipoIds === undefined) {
      throw new BadRequestException('Envíe al menos un permiso para cambiar');
    }

    const miembro = await this.buscarMembresia(departamentoId, usuarioId);
    if (actual.rol !== 'ADMIN') {
      if (dto.esJefe !== undefined) {
        throw new ForbiddenException('Solo un administrador puede nombrar o quitar jefes');
      }
      if (miembro.esJefe) {
        throw new ForbiddenException('Un jefe no puede modificar a otro jefe ni a sí mismo');
      }
    }

    if (dto.tipoIds) await this.exigirTiposDelDepartamento(departamentoId, dto.tipoIds);
    await this.dataSource.transaction(async (tx) => {
      if (Object.keys(cambios).length > 0) {
        await tx.update(UsuarioDepartamento, { departamentoId, usuarioId }, cambios);
      }
      if (dto.tipoIds) await reemplazarTiposMiembro(tx, departamentoId, usuarioId, dto.tipoIds);
    });
    return this.obtenerMiembro(departamentoId, usuarioId);
  }

  async quitar(
    departamentoId: string,
    usuarioId: string,
    actual: UsuarioSesion,
  ): Promise<void> {
    await this.exigirAdministrar(actual, departamentoId);
    const miembro = await this.buscarMembresia(departamentoId, usuarioId);
    if (actual.rol !== 'ADMIN' && miembro.esJefe) {
      throw new ForbiddenException('Un jefe no puede quitar a otro jefe ni a sí mismo');
    }
    await this.membresias.delete({ departamentoId, usuarioId });
  }

  // ---------- Submódulos del departamento ----------

  /** Los submódulos que maneja el departamento (ADMIN o su jefe: para asignarlos al equipo) */
  async tiposDelDepartamento(departamentoId: string, actual: UsuarioSesion): Promise<TipoDelDepartamento[]> {
    await this.exigirAdministrar(actual, departamentoId);
    return this.listarTiposDelDepartamento(departamentoId);
  }

  /**
   * Solo ADMIN: reemplaza los submódulos del departamento.
   * Si quita uno, también se les quita a los miembros que lo tenían (ON DELETE CASCADE).
   * Los documentos no cambian: solo quién los ve.
   */
  async asignarTiposDelDepartamento(departamentoId: string, tipoIds: number[]): Promise<TipoDelDepartamento[]> {
    await this.obtener(departamentoId);
    const ids = [...new Set(tipoIds)];
    if (ids.length > 0) {
      const existentes: { id: number }[] = await this.dataSource.query(
        `SELECT id FROM tipos_documento WHERE id = ANY($1::int[])`,
        [ids],
      );
      if (existentes.length !== ids.length) throw new BadRequestException('Algún submódulo no existe');
    }
    await this.dataSource.transaction(async (tx) => {
      await tx.query(
        `DELETE FROM departamento_tipos WHERE departamento_id = $1 AND NOT (tipo_documento_id = ANY($2::int[]))`,
        [departamentoId, ids],
      );
      if (ids.length > 0) {
        await tx.query(
          `INSERT INTO departamento_tipos (departamento_id, tipo_documento_id)
           SELECT $1, unnest($2::int[]) ON CONFLICT DO NOTHING`,
          [departamentoId, ids],
        );
      }
    });
    return this.listarTiposDelDepartamento(departamentoId);
  }

  // ---------- Ayudantes ----------

  private listarTiposDelDepartamento(departamentoId: string): Promise<TipoDelDepartamento[]> {
    return this.dataSource.query(
      `SELECT t.id, t.codigo, t.nombre, t.activo, m.nombre AS modulo
         FROM departamento_tipos dt
         JOIN tipos_documento t ON t.id = dt.tipo_documento_id
         LEFT JOIN modulos m    ON m.id = t.modulo_id
        WHERE dt.departamento_id = $1
        ORDER BY m.orden NULLS LAST, m.nombre, t.nombre`,
      [departamentoId],
    );
  }

  /** 400 si alguno de los submódulos no es del departamento (el jefe solo reparte los que tiene) */
  private async exigirTiposDelDepartamento(departamentoId: string, tipoIds: number[]) {
    const ids = [...new Set(tipoIds)];
    if (ids.length === 0) return;
    const filas: { tipo_documento_id: number }[] = await this.dataSource.query(
      `SELECT tipo_documento_id FROM departamento_tipos
        WHERE departamento_id = $1 AND tipo_documento_id = ANY($2::int[])`,
      [departamentoId, ids],
    );
    if (filas.length !== ids.length) {
      throw new BadRequestException('Solo se pueden asignar submódulos que el administrador dio a este departamento');
    }
  }

  /** 404 si el departamento no existe; luego, es ADMIN o jefe de ese departamento? */
  private async exigirAdministrar(actual: UsuarioSesion, departamentoId: string) {
    await this.obtener(departamentoId);
    await this.acceso.exigir(actual, departamentoId, 'administrar');
  }

  private async buscarMembresia(departamentoId: string, usuarioId: string) {
    const miembro = await this.membresias.findOneBy({ departamentoId, usuarioId });
    if (!miembro) throw new NotFoundException('La persona no pertenece a este departamento');
    return miembro;
  }

  private async obtenerMiembro(departamentoId: string, usuarioId: string): Promise<Miembro> {
    const miembro = await this.membresias.findOne({
      where: { departamentoId, usuarioId },
      relations: { usuario: true },
    });
    if (!miembro) throw new NotFoundException('La persona no pertenece a este departamento');
    const asignados: { tipo_documento_id: number }[] = await this.dataSource.query(
      `SELECT tipo_documento_id FROM miembro_tipos WHERE departamento_id = $1 AND usuario_id = $2`,
      [departamentoId, usuarioId],
    );
    return aMiembro(miembro, asignados.map((a) => Number(a.tipo_documento_id)));
  }
}

/** Reemplaza los submódulos de un miembro (dentro de una transacción) */
async function reemplazarTiposMiembro(tx: EntityManager, departamentoId: string, usuarioId: string, tipoIds: number[]) {
  const ids = [...new Set(tipoIds)];
  await tx.query(`DELETE FROM miembro_tipos WHERE departamento_id = $1 AND usuario_id = $2`, [departamentoId, usuarioId]);
  if (ids.length > 0) {
    await tx.query(
      `INSERT INTO miembro_tipos (usuario_id, departamento_id, tipo_documento_id)
       SELECT $1, $2, unnest($3::int[])`,
      [usuarioId, departamentoId, ids],
    );
  }
}

// solo los datos necesarios: nunca el hash ni el rol de la persona
function aMiembro(m: UsuarioDepartamento, tipoIds: number[]): Miembro {
  return {
    usuarioId: m.usuarioId,
    nombre: m.usuario!.nombre,
    correo: m.usuario!.correo,
    activo: m.usuario!.activo,
    esJefe: m.esJefe,
    puedeSubir: m.puedeSubir,
    puedeDescargar: m.puedeDescargar,
    puedeCrearCarpetas: m.puedeCrearCarpetas,
    puedeAprobar: m.puedeAprobar,
    tipoIds,
    asignadoEn: m.asignadoEn,
  };
}