import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiProduces,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuditoriaService } from '../auditoria/auditoria.service';
import {
  Contexto,
  type ContextoPeticion,
} from '../auditoria/contexto-peticion.decorator';
import type { UsuarioSesion } from '../auth/sesion-usuario';
import { UsuarioActual } from '../auth/usuario-actual.decorator';
import { BuscarFacturasDto } from './dto/buscar-facturas.dto';
import {
  SubirFacturaConArchivoDto,
  SubirFacturaDto,
} from './dto/subir-factura.dto';
import { FacturasPorCobrarService } from './facturas-por-cobrar.service';

const MAX_BYTES = 20 * 1024 * 1024; // 20 MB, igual que el CHECK de la BD

// los permisos ya no van por rol (@Roles): los revisa el servicio segun el
// departamento de cada factura y lo que el jefe permitio a cada persona
@ApiTags('Facturas por cobrar')
@ApiTooManyRequestsResponse({
  description: 'Demasiadas peticiones; espere e intente de nuevo',
})
@ApiNotFoundResponse({ description: 'No existe o es de otro departamento' })
@Controller('facturas-por-cobrar')
export class FacturasPorCobrarController {
  constructor(
    private readonly servicio: FacturasPorCobrarService,
    private readonly auditoria: AuditoriaService,
  ) {}

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post()
  @UseInterceptors(
    FileInterceptor('archivo', {
      limits: { fileSize: MAX_BYTES, files: 1, fields: 20 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: SubirFacturaConArchivoDto })
  @ApiOperation({
    summary: 'Subir una factura a un departamento',
    description:
      'Requiere permiso de subir en el departamento. Acepta PDF, PNG o JPEG (máx. 20 MB). Límite: 10 subidas por minuto.',
  })
  @ApiCreatedResponse({ description: 'Factura guardada' })
  @ApiBadRequestResponse({
    description: 'Datos inválidos o el archivo no es PDF/PNG/JPEG',
  })
  @ApiForbiddenResponse({ description: 'Su jefe no le permite subir en ese departamento' })
  @ApiConflictResponse({
    description: 'El número de factura o el archivo ya existen',
  })
  @ApiPayloadTooLargeResponse({ description: 'El archivo pasa de 20 MB' })
  async subir(
    @UploadedFile() archivo: Express.Multer.File | undefined,
    @Body() dto: SubirFacturaDto,
    @UsuarioActual() usuario: UsuarioSesion,
    @Contexto() ctx: ContextoPeticion,
  ) {
    const factura = await this.servicio.subir(archivo, dto, usuario);
    await this.auditoria.registrar(ctx, {
      accion: 'FACTURA_SUBIDA',
      entidad: 'factura',
      entidadId: factura.id,
      detalle: { numeroFactura: factura.numeroFactura },
    });
    return factura;
  }

  @Get()
  @ApiOperation({
    summary: 'Buscar facturas de mis departamentos',
    description:
      'Todos los filtros son opcionales. Solo devuelve facturas de los departamentos del usuario (ADMIN: todas).',
  })
  @ApiOkResponse({ description: 'Página de resultados con total y totalPaginas' })
  @ApiBadRequestResponse({ description: 'Filtro inválido o parámetro desconocido' })
  buscar(
    @Query() filtros: BuscarFacturasDto,
    @UsuarioActual() usuario: UsuarioSesion,
  ) {
    return this.servicio.buscar(filtros, usuario);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Obtener los datos de una factura' })
  @ApiOkResponse({ description: 'La factura (sin datos internos del archivo)' })
  @ApiBadRequestResponse({ description: 'El id no es un UUID' })
  obtener(
    @Param('id', ParseUUIDPipe) id: string,
    @UsuarioActual() usuario: UsuarioSesion,
  ) {
    return this.servicio.obtenerConAcceso(id, usuario);
  }

  @Get(':id/archivo')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @ApiOperation({
    summary: 'Ver el documento',
    description: 'Para el visor del sistema. Cualquier miembro del departamento. Queda en la auditoría.',
  })
  @ApiProduces('application/pdf', 'image/png', 'image/jpeg')
  @ApiOkResponse({ description: 'El archivo original (inline)' })
  async ver(
    @Param('id', ParseUUIDPipe) id: string,
    @UsuarioActual() usuario: UsuarioSesion,
    @Contexto() ctx: ContextoPeticion,
  ): Promise<StreamableFile> {
    const { contenido, tipo, nombre, numero } = await this.servicio.archivo(id, usuario, 'ver');
    await this.auditoria.registrar(ctx, {
      accion: 'DOCUMENTO_VISTO',
      entidad: 'factura',
      entidadId: id,
      detalle: { numeroFactura: numero },
    });
    return new StreamableFile(contenido, {
      type: tipo,
      disposition: `inline; filename="${nombre}"`,
      length: contenido.length,
    });
  }

  @Get(':id/descarga')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @ApiOperation({
    summary: 'Descargar el documento',
    description:
      'Requiere permiso de descarga en el departamento. Imprimir cuenta como descargar. Queda en la auditoría.',
  })
  @ApiProduces('application/pdf', 'image/png', 'image/jpeg')
  @ApiOkResponse({ description: 'El archivo original (attachment)' })
  @ApiForbiddenResponse({ description: 'Su jefe no le permite descargar' })
  async descarga(
    @Param('id', ParseUUIDPipe) id: string,
    @UsuarioActual() usuario: UsuarioSesion,
    @Contexto() ctx: ContextoPeticion,
  ): Promise<StreamableFile> {
    const { contenido, tipo, nombre, numero } = await this.servicio.archivo(id, usuario, 'descargar');
    await this.auditoria.registrar(ctx, {
      accion: 'FACTURA_DESCARGADA',
      entidad: 'factura',
      entidadId: id,
      detalle: { numeroFactura: numero },
    });
    return new StreamableFile(contenido, {
      type: tipo,
      disposition: `attachment; filename="${nombre}"`,
      length: contenido.length,
    });
  }
}