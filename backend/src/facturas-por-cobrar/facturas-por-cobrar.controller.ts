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
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiProduces,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuditoriaService } from '../auditoria/auditoria.service';
import {
  Contexto,
  type ContextoPeticion,
} from '../auditoria/contexto-peticion.decorator';
import {
  SubirFacturaConArchivoDto,
  SubirFacturaDto,
} from './dto/subir-factura.dto';
import { BuscarFacturasDto } from './dto/buscar-facturas.dto';
import { FacturasPorCobrarService } from './facturas-por-cobrar.service';
import { Roles } from '../auth/roles.decorator';
import type { UsuarioSesion } from '../auth/sesion-usuario';
import { UsuarioActual } from '../auth/usuario-actual.decorator';

const MAX_BYTES = 20 * 1024 * 1024; // 20 MB, igual que el CHECK de la BD

@ApiTags('Facturas por cobrar')
@ApiTooManyRequestsResponse({
  description: 'Demasiadas peticiones; espere e intente de nuevo',
})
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
  @Roles('ADMIN', 'USUARIO')   // TEMPORAL: en B2-c se cambia por permisos del departamento
  @ApiForbiddenResponse({ description: 'Su rolno permite subir facturas' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: SubirFacturaConArchivoDto })
  @ApiOperation({
    description:
      'Acepta PDF, PNG o JPEG (max. 20 MB). Limite: 10 subidas por minuto.',
  })
  @ApiCreatedResponse({ description: 'Factura guardada ' })
  @ApiBadRequestResponse({
    description: 'Datos invalidos o el archivo no es PDF/PNG/JPEG',
  })
  @ApiConflictResponse({
    description: 'El numero de factura o el archivo ya existen',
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
    summary: 'Buscar facturas con filtros y paginacion',
    description:
      'Todos los filtros son opcionales. Orden: fecha de emision (mas reciente primero).',
  })
  @ApiOkResponse({
    description: 'Pagina de resultados con total y totalPaginas',
  })
  @ApiBadRequestResponse({
    description: 'Filtro invalido o parametro desconocido',
  })
  buscar(@Query() filtros: BuscarFacturasDto) {
    return this.servicio.buscar(filtros);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Obtener los datos de una factura' })
  @ApiOkResponse({ description: 'La factura (sin datos internos el archivo)' })
  @ApiBadRequestResponse({ description: 'El id no es un UUID' })
  @ApiNotFoundResponse({ description: 'No existe' })
  obtener(@Param('id', ParseUUIDPipe) id: string) {
    return this.servicio.obtener(id);
  }

      @Get(':id/archivo')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @ApiOperation({
    summary: 'Ver el documento',
    description: 'Para mostrarlo en el visor del sistema. Todos los roles. Queda en la auditoría.',
  })
  @ApiProduces('application/pdf', 'image/png', 'image/jpeg')
  @ApiOkResponse({ description: 'El archivo original (inline)' })
  @ApiNotFoundResponse({ description: 'No existe' })
  async ver(
    @Param('id', ParseUUIDPipe) id: string,
    @Contexto() ctx: ContextoPeticion,
  ): Promise<StreamableFile> {
    const { contenido, tipo, nombre } = await this.servicio.archivo(id);
    await this.auditoria.registrar(ctx, {
      accion: 'DOCUMENTO_VISTO',
      entidad: 'factura',
      entidadId: id,
    });
    return new StreamableFile(contenido, {
      type: tipo,
      disposition: `inline; filename="${nombre}"`,
      length: contenido.length,
    });
  }

  @Get(':id/descarga')
    @Roles('ADMIN', 'USUARIO')   // TEMPORAL: en B2-c se cambia por permisos del departamento
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @ApiOperation({
    summary: 'Descargar el documento',
    description: 'Requiere permiso de descarga en el departamento. Imprimir cuenta como descargar. Queda en la auditoría.',
  })
  @ApiProduces('application/pdf', 'image/png', 'image/jpeg')
  @ApiOkResponse({ description: 'El archivo original (attachment)' })
  @ApiForbiddenResponse({ description: 'Su rol no permite descargar' })
  @ApiNotFoundResponse({ description: 'No existe' })
  async descarga(
    @Param('id', ParseUUIDPipe) id: string,
    @Contexto() ctx: ContextoPeticion,
  ): Promise<StreamableFile> {
    const { contenido, tipo, nombre } = await this.servicio.archivo(id);
    await this.auditoria.registrar(ctx, {
      accion: 'FACTURA_DESCARGADA',
      entidad: 'factura',
      entidadId: id,
    });
    return new StreamableFile(contenido, {
      type: tipo,
      disposition: `attachment; filename="${nombre}"`,
      length: contenido.length,
    });
  }
}