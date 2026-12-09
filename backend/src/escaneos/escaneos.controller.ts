import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { Contexto, type ContextoPeticion } from '../auditoria/contexto-peticion.decorator';
import { Roles } from '../auth/roles.decorator';
import { ActualizarFuenteEscaneoDto, CrearFuenteEscaneoDto } from './dto/fuente-escaneo.dto';
import { EscaneosService } from './escaneos.service';

@ApiTags('Escáneres')
@ApiForbiddenResponse({ description: 'Solo administradores' })
@Roles('ADMIN')
@Controller('escaneos/fuentes')
export class EscaneosController {
  constructor(
    private readonly servicio: EscaneosService,
    private readonly auditoria: AuditoriaService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Impresoras que escanean al SGD y a qué departamento mandan' })
  @ApiOkResponse({ description: 'Lista con departamento, carpeta y último escaneo recibido' })
  listar() {
    return this.servicio.listar();
  }

  @Get('configuracion')
  @ApiOperation({
    summary: 'Datos para configurar las impresoras',
    description: 'Servidor, carpeta compartida y usuario (iguales para todas). La contraseña NUNCA se muestra.',
  })
  configuracion() {
    return this.servicio.configuracion();
  }

  @Post()
  @ApiOperation({
    summary: 'Agregar una impresora (el SGD crea su subcarpeta)',
    description: 'subcarpeta = la carpeta donde la impresora deja sus escaneos, dentro de ESCANEOS_CARPETA.',
  })
  @ApiBadRequestResponse({ description: 'Datos inválidos, departamento o carpeta no válidos' })
  @ApiConflictResponse({ description: 'Ya hay una impresora con esa subcarpeta' })
  async crear(@Body() dto: CrearFuenteEscaneoDto, @Contexto() ctx: ContextoPeticion) {
    const fuente = await this.servicio.crear(dto);
    await this.auditoria.registrar(ctx, {
      accion: 'ESCANER_CONFIGURADO',
      entidad: 'fuente_escaneo',
      entidadId: String(fuente.id),
      detalle: { nombre: fuente.nombre, subcarpeta: fuente.subcarpeta },
    });
    return fuente;
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Cambiar nombre, destino o activar/desactivar una impresora' })
  @ApiBadRequestResponse({ description: 'Datos inválidos' })
  async actualizar(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ActualizarFuenteEscaneoDto,
    @Contexto() ctx: ContextoPeticion,
  ) {
    const fuente = await this.servicio.actualizar(id, dto);
    await this.auditoria.registrar(ctx, {
      accion: 'ESCANER_CONFIGURADO',
      entidad: 'fuente_escaneo',
      entidadId: String(id),
      detalle: { nombre: fuente.nombre, cambios: dto },
    });
    return fuente;
  }
}
