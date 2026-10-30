import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, FindOptionsWhere, ILike, LessThanOrEqual, MoreThanOrEqual, Repository } from 'typeorm';
import { escaparLike } from '../facturas-por-cobrar/archivos';
import type { ContextoPeticion } from './contexto-peticion.decorator';
import { BuscarAuditoriaDto } from './dto/buscar-auditoria.dto';
import { Accion, RegistroAuditoria } from './registro-auditoria.entity';

interface DatosAuditoria {
  accion: Accion;
  usuario?: string; // solo si es distinto al de la sesión (ej. en el login)
  entidad?: string;
  entidadId?: string;
  detalle?: Record<string, unknown>;
}

// Honduras usa UTC-6 todo el año (sin horario de verano)
const ZONA = '-06:00';

@Injectable()
export class AuditoriaService {
  private readonly logger = new Logger('Auditoria');

  constructor(
    @InjectRepository(RegistroAuditoria)
    private readonly registros: Repository<RegistroAuditoria>,
  ) {}

  async registrar(ctx: ContextoPeticion, datos: DatosAuditoria): Promise<void> {
    try {
      const registro = this.registros.create({
        usuario: datos.usuario ?? ctx.usuario,
        accion: datos.accion,
        entidad: datos.entidad ?? null,
        entidadId: datos.entidadId ?? null,
        detalle: datos.detalle ?? null,
        ip: ctx.ip,
        idPeticion: ctx.idPeticion,
      });
      await this.registros.save(registro);
    } catch (error) {
      this.logger.error(
        `[${ctx.idPeticion}] No se pudo registrar ${datos.accion}`,
        (error as Error).stack,
      );
    }
  }

  async buscar(filtros: BuscarAuditoriaDto) {
    const { usuario, accion, entidad, entidadId, desde, hasta, pagina, porPagina } = filtros;

    if (desde && hasta && hasta < desde) {
      throw new BadRequestException('hasta no puede ser anterior a desde');
    }

    const where: FindOptionsWhere<RegistroAuditoria> = {};
    if (usuario) where.usuario = ILike(`%${escaparLike(usuario)}%`);
    if (accion) where.accion = accion;
    if (entidad) where.entidad = entidad;
    if (entidadId) where.entidadId = entidadId;

    // dias completos en hora de honduras: desde 00:00 hasta 23:59:59
    const inicio = desde ? new Date(`${desde}T00:00:00${ZONA}`) : undefined;
    const fin = hasta ? new Date(`${hasta}T23:59:59.999${ZONA}`) : undefined;
    if (inicio && fin) where.ocurridoEn = Between(inicio, fin);
    else if (inicio) where.ocurridoEn = MoreThanOrEqual(inicio);
    else if (fin) where.ocurridoEn = LessThanOrEqual(fin);

    const [datos, total] = await this.registros.findAndCount({
      where,
      order: { ocurridoEn: 'DESC', id: 'DESC' },
      skip: (pagina - 1) * porPagina,
      take: porPagina,
    });

    return { datos, total, pagina, porPagina, totalPaginas: Math.ceil(total / porPagina) };
  }
}