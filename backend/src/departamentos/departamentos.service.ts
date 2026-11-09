import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, In, Not, QueryFailedError, Repository } from 'typeorm';
import type { UsuarioSesion } from '../auth/sesion-usuario';
import { escaparLike } from '../facturas-por-cobrar/archivos';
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
      return todos.map((d) => ({
        id: d.id,
        nombre: d.nombre,
        esJefe: true,
        puedeSubir: true,
        puedeDescargar: true,
        puedeCrearCarpetas: true,
      }));
    }
    const filas = await this.membresias.find({
      where: { usuarioId: usuario.id, departamento: { activo: true } },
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
    return filas.map(aMiembro);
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
    if (dto.esJefe !== undefined && actual.rol !== 'ADMIN') {
      throw new ForbiddenException('Solo un administrador puede nombrar jefes');
    }
    const usuario = await this.usuarios.findOneBy({ id: dto.usuarioId, activo: true });
    if (!usuario) throw new NotFoundException('El usuario no existe o está desactivado');

    try {
      await this.membresias.insert({
        departamentoId,
        usuarioId: dto.usuarioId,
        esJefe: dto.esJefe ?? false,
        puedeSubir: dto.puedeSubir ?? true,
        puedeDescargar: dto.puedeDescargar ?? true,
        puedeCrearCarpetas: dto.puedeCrearCarpetas ?? false,
      });
    } catch (e) {
      if (esDuplicado(e)) throw new ConflictException('La persona ya pertenece a este departamento');
      throw e;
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
    if (Object.keys(cambios).length === 0) {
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

    await this.membresias.update({ departamentoId, usuarioId }, cambios);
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

  // ---------- Ayudantes ----------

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
    return aMiembro(miembro);
  }
}

// solo los datos necesarios: nunca el hash ni el rol de la persona
function aMiembro(m: UsuarioDepartamento): Miembro {
  return {
    usuarioId: m.usuarioId,
    nombre: m.usuario!.nombre,
    correo: m.usuario!.correo,
    activo: m.usuario!.activo,
    esJefe: m.esJefe,
    puedeSubir: m.puedeSubir,
    puedeDescargar: m.puedeDescargar,
    puedeCrearCarpetas: m.puedeCrearCarpetas,
    asignadoEn: m.asignadoEn,
  };
}