import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { mkdir } from 'node:fs/promises';
import { hostname } from 'node:os';
import { resolve, sep } from 'node:path';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, QueryFailedError, Repository } from 'typeorm';
import { Carpeta } from '../carpetas/carpeta.entity';
import { Departamento } from '../departamentos/departamento.entity';
import { ActualizarFuenteEscaneoDto, CrearFuenteEscaneoDto } from './dto/fuente-escaneo.dto';
import { FuenteEscaneo } from './fuente-escaneo.entity';

const esDuplicado = (e: unknown) =>
  e instanceof QueryFailedError && (e.driverError as { code?: string }).code === '23505';

/** Lo que TI escribe en cada impresora (todas iguales salvo la subcarpeta). Nunca la contraseña. */
export interface ConfiguracionEscaneo {
  activo: boolean; // false = falta ESCANEOS_CARPETA: no se importa nada
  servidor: string;
  recurso: string; // la carpeta compartida
  usuario: string;
}

/** Solo ADMIN: qué impresora manda a qué departamento */
@Injectable()
export class EscaneosService {
  private readonly log = new Logger(EscaneosService.name);

  constructor(
    @InjectRepository(FuenteEscaneo) private readonly fuentes: Repository<FuenteEscaneo>,
    @InjectRepository(Departamento) private readonly departamentos: Repository<Departamento>,
    @InjectRepository(Carpeta) private readonly carpetas: Repository<Carpeta>,
  ) {}

  /** con el nombre del departamento y de la carpeta, para la pantalla */
  async listar() {
    const filas: Record<string, unknown>[] = await this.fuentes.query(
      `SELECT f.id, f.nombre, f.subcarpeta, f.departamento_id AS "departamentoId", d.nombre AS departamento,
              f.carpeta_id AS "carpetaId", c.nombre AS carpeta, f.activo, f.ultimo_recibido_en AS "ultimoRecibidoEn"
         FROM fuentes_escaneo f
         JOIN departamentos d ON d.id = f.departamento_id
         LEFT JOIN carpetas c ON c.id = f.carpeta_id
        ORDER BY f.nombre`,
    );
    return filas;
  }

  /** Los datos para configurar las impresoras (vienen de la configuración del servidor, no de la BD) */
  configuracion(): ConfiguracionEscaneo {
    return {
      activo: Boolean(process.env.ESCANEOS_CARPETA?.trim()),
      servidor: process.env.ESCANEOS_SERVIDOR?.trim() || hostname(),
      recurso: process.env.ESCANEOS_RECURSO?.trim() || 'escaneos',
      usuario: process.env.ESCANEOS_USUARIO?.trim() || 'escaner-sgd',
    };
  }

  async crear(dto: CrearFuenteEscaneoDto): Promise<FuenteEscaneo & { carpetaCreada: boolean }> {
    await this.validarDestino(dto.departamentoId, dto.carpetaId ?? null);
    let fuente: FuenteEscaneo;
    try {
      fuente = await this.fuentes.save(
        this.fuentes.create({
          nombre: dto.nombre,
          subcarpeta: dto.subcarpeta,
          departamentoId: dto.departamentoId,
          carpetaId: dto.carpetaId ?? null,
        }),
      );
    } catch (e) {
      if (esDuplicado(e)) throw new ConflictException('Ya hay una impresora con esa subcarpeta');
      throw e;
    }
    // la subcarpeta se crea sola: TI ya no la hace a mano (hereda los permisos de la carpeta de escaneos)
    return { ...fuente, carpetaCreada: await this.crearSubcarpeta(fuente.subcarpeta) };
  }

  /** true si la subcarpeta quedó lista; false si no hay ESCANEOS_CARPETA o no se pudo (se avisa en pantalla) */
  private async crearSubcarpeta(subcarpeta: string): Promise<boolean> {
    const base = process.env.ESCANEOS_CARPETA?.trim();
    if (!base) return false;
    const raiz = resolve(base);
    const destino = resolve(raiz, subcarpeta);
    if (!destino.startsWith(raiz + sep)) return false; // nunca fuera de la carpeta de escaneos
    try {
      await mkdir(destino, { recursive: true });
      return true;
    } catch (e) {
      this.log.error(`No se pudo crear la subcarpeta de escaneo: ${(e as Error).name}`);
      return false;
    }
  }

  async actualizar(id: number, dto: ActualizarFuenteEscaneoDto): Promise<FuenteEscaneo> {
    const fuente = await this.fuentes.findOneBy({ id });
    if (!fuente) throw new NotFoundException('No existe esa impresora');
    if (Object.values(dto).every((v) => v === undefined)) throw new BadRequestException('Envíe al menos un cambio');

    const departamentoId = dto.departamentoId ?? fuente.departamentoId;
    // si cambia de departamento sin decir carpeta, va a la raíz (la carpeta vieja es de otro departamento)
    const carpetaId =
      dto.carpetaId !== undefined ? dto.carpetaId : dto.departamentoId ? null : fuente.carpetaId;
    await this.validarDestino(departamentoId, carpetaId);

    if (dto.nombre !== undefined) fuente.nombre = dto.nombre;
    if (dto.activo !== undefined) fuente.activo = dto.activo;
    fuente.departamentoId = departamentoId;
    fuente.carpetaId = carpetaId;
    return this.fuentes.save(fuente);
  }

  /** el departamento existe y está activo; la carpeta (si hay) es de ESE departamento y no está borrada */
  private async validarDestino(departamentoId: string, carpetaId: string | null) {
    const depto = await this.departamentos.findOneBy({ id: departamentoId, activo: true });
    if (!depto) throw new BadRequestException('El departamento no existe o está desactivado');
    if (depto.esHistorico) throw new BadRequestException('Los escaneos no pueden ir a Datos históricos');
    if (carpetaId) {
      const carpeta = await this.carpetas.findOneBy({ id: carpetaId, departamentoId, eliminadoEn: IsNull() });
      if (!carpeta) throw new BadRequestException('La carpeta no es de ese departamento o está en la papelera');
    }
  }
}