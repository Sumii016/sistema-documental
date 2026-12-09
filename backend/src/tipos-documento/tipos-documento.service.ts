import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import type { UsuarioSesion } from '../auth/sesion-usuario';
import { AccesoService, TIPO_PARA_TODOS } from '../departamentos/acceso.service';
import { ActualizarTipoDocumentoDto } from './dto/actualizar-tipo-documento.dto';
import { ConfigurarTipoDto } from './dto/configurar-tipo.dto';
import { CrearTipoDocumentoDto } from './dto/crear-tipo-documento.dto';
import { ActualizarModuloDto, CrearModuloDto } from './dto/modulo.dto';
import { Modulo } from './modulo.entity';
import { TipoDocumento } from './tipo-documento.entity';

/** error 23505 de PostgreSQL = se repite un valor unico (codigo o nombre) */
function esDuplicado(e: unknown): boolean {
  return e instanceof QueryFailedError && (e.driverError as { code?: string })?.code === '23505';
}

@Injectable()
export class TiposDocumentoService {
  constructor(
    @InjectRepository(TipoDocumento) private readonly tipos: Repository<TipoDocumento>,
    @InjectRepository(Modulo) private readonly modulos: Repository<Modulo>,
    private readonly acceso: AccesoService,
  ) {}

  // ---------- Tipos de documento (submodulos) ----------

  listar(): Promise<TipoDocumento[]> {
    return this.tipos.find({ order: { codigo: 'ASC' } });
  }

  async obtener(id: number): Promise<TipoDocumento> {
    const tipo = await this.tipos.findOneBy({ id });
    if (!tipo) throw new NotFoundException('No existe ese tipo de documento');
    return tipo;
  }

  async crear(dto: CrearTipoDocumentoDto): Promise<TipoDocumento> {
    if (dto.moduloId) await this.moduloExistente(dto.moduloId);
    try {
      const { id } = await this.tipos.save(
        this.tipos.create({ codigo: dto.codigo, nombre: dto.nombre, moduloId: dto.moduloId ?? null }),
      );
      return this.obtener(id);
    } catch (e) {
      if (esDuplicado(e)) throw new ConflictException(`Ya existe un tipo con el código ${dto.codigo}`);
      throw e;
    }
  }

  async actualizar(id: number, dto: ActualizarTipoDocumentoDto): Promise<TipoDocumento> {
    if (dto.nombre === undefined && dto.activo === undefined && dto.moduloId === undefined) {
      throw new BadRequestException('Envíe al menos un campo: nombre, activo o moduloId');
    }
    const tipo = await this.obtener(id);
    if (dto.moduloId) await this.moduloExistente(dto.moduloId);

    if (dto.nombre !== undefined) tipo.nombre = dto.nombre;
    if (dto.activo !== undefined) tipo.activo = dto.activo;
    if (dto.moduloId !== undefined) tipo.moduloId = dto.moduloId; // null = suelto
    await this.tipos.save(tipo);
    return this.obtener(id);
  }

  /**
   * Solo ADMIN: los campos propios del submódulo y sus pistas para reconocerlo.
   * Reemplaza la configuración completa. Los documentos ya guardados NO se tocan:
   * si se quita un campo, sus valores siguen guardados (y se vuelven a ver si se agrega otra vez).
   */
  async configurar(id: number, dto: ConfigurarTipoDto): Promise<TipoDocumento> {
    const tipo = await this.obtener(id);
    const claves = dto.campos.map((c) => c.clave);
    if (new Set(claves).size !== claves.length) throw new BadRequestException('Hay dos campos con la misma clave');
    const etiquetas = dto.campos.map((c) => c.etiqueta.toLowerCase());
    if (new Set(etiquetas).size !== etiquetas.length) throw new BadRequestException('Hay dos campos con el mismo nombre');

    tipo.campos = dto.campos.map((c) => ({
      clave: c.clave,
      etiqueta: c.etiqueta,
      tipo: c.tipo,
      obligatorio: c.obligatorio,
      // si no dicen cómo aparece en el papel, se busca por su nombre
      comoAparece: c.comoAparece.length > 0 ? [...new Set(c.comoAparece)] : [c.etiqueta],
    }));
    tipo.pistas = [...new Set(dto.pistas)];
    await this.tipos.save(tipo);
    return this.obtener(id);
  }

  // ---------- Modulos ----------

  /**
   * modulos con sus submodulos, para el menu y la pantalla de administracion.
   * `sueltos`: los tipos sin modulo (aparecen directos en el menu).
   * Cada persona recibe solo los submódulos que puede ver ("Otro" siempre); el ADMIN, todos.
   */
  async arbol(usuario: UsuarioSesion) {
    const [modulos, todos, permitidos] = await Promise.all([
      this.modulos.find({ order: { orden: 'ASC', nombre: 'ASC' } }),
      this.tipos.find({ order: { nombre: 'ASC' } }),
      this.acceso.tiposVisibles(usuario),
    ]);
    const tipos = permitidos === null
      ? todos
      : todos.filter((t) => t.codigo === TIPO_PARA_TODOS || permitidos.includes(t.id));
    return {
      modulos: modulos.map((m) => ({ ...m, tipos: tipos.filter((t) => t.moduloId === m.id) })),
      sueltos: tipos.filter((t) => t.moduloId === null),
    };
  }

  async crearModulo(dto: CrearModuloDto): Promise<Modulo> {
    try {
      const { id } = await this.modulos.save(this.modulos.create({ nombre: dto.nombre, orden: dto.orden ?? 0 }));
      return this.moduloExistente(id);
    } catch (e) {
      if (esDuplicado(e)) throw new ConflictException(`Ya existe un módulo llamado "${dto.nombre}"`);
      throw e;
    }
  }

  async actualizarModulo(id: number, dto: ActualizarModuloDto): Promise<Modulo> {
    if (dto.nombre === undefined && dto.orden === undefined && dto.activo === undefined) {
      throw new BadRequestException('Envíe al menos un campo: nombre, orden o activo');
    }
    const modulo = await this.moduloExistente(id);
    if (dto.nombre !== undefined) modulo.nombre = dto.nombre;
    if (dto.orden !== undefined) modulo.orden = dto.orden;
    if (dto.activo !== undefined) modulo.activo = dto.activo;
    try {
      await this.modulos.save(modulo);
    } catch (e) {
      if (esDuplicado(e)) throw new ConflictException(`Ya existe un módulo llamado "${dto.nombre}"`);
      throw e;
    }
    return this.moduloExistente(id);
  }

  private async moduloExistente(id: number): Promise<Modulo> {
    const modulo = await this.modulos.findOneBy({ id });
    if (!modulo) throw new NotFoundException('No existe ese módulo');
    return modulo;
  }
}