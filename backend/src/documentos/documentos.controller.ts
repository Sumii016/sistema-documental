import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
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
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuditoriaService } from '../auditoria/auditoria.service';
import {
  Contexto,
  type ContextoPeticion,
} from '../auditoria/contexto-peticion.decorator';
import { Roles } from '../auth/roles.decorator';
import type { UsuarioSesion } from '../auth/sesion-usuario';
import { UsuarioActual } from '../auth/usuario-actual.decorator';
import { DocumentosService } from './documentos.service';
import {
  ActualizarDocumentoDto,
  BuscarDocumentosDto,
  ListarDocumentosDto,
  PapeleraDocumentosDto,
  SubirDocumentoConArchivoDto,
  SubirDocumentoDto,
} from './dto/documento.dto';
import { disposicion } from './tipos-archivo';

const MAX_BYTES = 20 * 1024 * 1024; // 20 MB, igual que el CHECK de la BD

@ApiTags('Documentos')
@ApiNotFoundResponse({ description: 'No existe o es de otro departamento' })
@ApiTooManyRequestsResponse({ description: 'Demasiadas peticiones; espere e intente de nuevo' })
@Controller('documentos')
export class DocumentosController {
  constructor(
    private readonly servicio: DocumentosService,
    private readonly auditoria: AuditoriaService,
  ) {}

  @Post()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @UseInterceptors(
    FileInterceptor('archivo', { limits: { fileSize: MAX_BYTES, files: 1, fields: 10 } }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: SubirDocumentoConArchivoDto })
  @ApiOperation({
    summary: 'Subir un documento a una carpeta (o a la raíz del departamento)',
    description: 'Requiere permiso de subir. PDF, PNG, JPEG o Excel sin macros (máx. 20 MB). 30 por minuto.',
  })
  @ApiCreatedResponse({ description: 'Guardado' })
  @ApiBadRequestResponse({ description: 'Datos inválidos o tipo de archivo no permitido' })
  @ApiForbiddenResponse({ description: 'Su jefe no le permite subir' })
  @ApiConflictResponse({ description: 'El archivo ya está en el departamento' })
  @ApiPayloadTooLargeResponse({ description: 'El archivo pasa de 20 MB' })
  async subir(
    @UploadedFile() archivo: Express.Multer.File | undefined,
    @Body() dto: SubirDocumentoDto,
    @UsuarioActual() usuario: UsuarioSesion,
    @Contexto() ctx: ContextoPeticion,
  ) {
    const documento = await this.servicio.subir(archivo, dto, usuario);
    await this.auditoria.registrar(ctx, {
      accion: 'DOCUMENTO_SUBIDO',
      entidad: 'documento',
      entidadId: documento.id,
      detalle: { nombre: documento.nombreOriginal, departamento: documento.departamento },
    });
    return documento;
  }

  // las rutas fijas (buscar, papelera) van ANTES de las que llevan :id

  @Get()
  @ApiOperation({ summary: 'Documentos de una carpeta (sin carpeta: la raíz del departamento)' })
  @ApiOkResponse({ description: 'Página de resultados' })
  listar(@Query() filtros: ListarDocumentosDto, @UsuarioActual() usuario: UsuarioSesion) {
    return this.servicio.listar(filtros, usuario);
  }

  @Get('buscar')
  @ApiOperation({
    summary: 'Buscar en mis departamentos',
    description:
      'q = número, RTN (14 dígitos) o parte del nombre del archivo. Filtros: formato (pdf, imagen, excel), tipo, fechas de subida desde 2026-01-01 hasta hoy.',
  })
  @ApiOkResponse({ description: 'Página de resultados' })
  @ApiBadRequestResponse({ description: 'Filtro inválido o fecha fuera de rango' })
  buscar(@Query() filtros: BuscarDocumentosDto, @UsuarioActual() usuario: UsuarioSesion) {
    return this.servicio.buscar(filtros, usuario);
  }

  @Get('papelera')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Documentos borrados uno por uno (los de una carpeta borrada vuelven con ella)' })
  @ApiForbiddenResponse({ description: 'Solo administradores' })
  papelera(@Query() q: PapeleraDocumentosDto) {
    return this.servicio.papelera(q.departamentoId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Datos de un documento' })
  obtener(@Param('id', ParseUUIDPipe) id: string, @UsuarioActual() usuario: UsuarioSesion) {
    return this.servicio.obtener(id, usuario);
  }

  @Get(':id/archivo')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @ApiOperation({ summary: 'Ver el documento en el visor', description: 'Cualquier miembro. Queda en la auditoría.' })
  async ver(
    @Param('id', ParseUUIDPipe) id: string,
    @UsuarioActual() usuario: UsuarioSesion,
    @Contexto() ctx: ContextoPeticion,
  ): Promise<StreamableFile> {
    const { contenido, tipo, nombre } = await this.servicio.archivo(id, usuario, 'ver');
    await this.auditoria.registrar(ctx, {
      accion: 'DOCUMENTO_VISTO',
      entidad: 'documento',
      entidadId: id,
      detalle: { nombre },
    });
    return new StreamableFile(contenido, {
      type: tipo,
      disposition: disposicion('inline', nombre),
      length: contenido.length,
    });
  }

  @Get(':id/descarga')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @ApiOperation({ summary: 'Descargar el documento', description: 'Requiere permiso de descarga. Queda en la auditoría.' })
  @ApiForbiddenResponse({ description: 'Su jefe no le permite descargar' })
  async descarga(
    @Param('id', ParseUUIDPipe) id: string,
    @UsuarioActual() usuario: UsuarioSesion,
    @Contexto() ctx: ContextoPeticion,
  ): Promise<StreamableFile> {
    const { contenido, tipo, nombre } = await this.servicio.archivo(id, usuario, 'descargar');
    await this.auditoria.registrar(ctx, {
      accion: 'DOCUMENTO_DESCARGADO',
      entidad: 'documento',
      entidadId: id,
      detalle: { nombre },
    });
    return new StreamableFile(contenido, {
      type: tipo,
      disposition: disposicion('attachment', nombre),
      length: contenido.length,
    });
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Corregir número, RTN o tipo', description: 'Requiere permiso de subir.' })
  @ApiForbiddenResponse({ description: 'Su jefe no le permite subir' })
  async actualizar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ActualizarDocumentoDto,
    @UsuarioActual() usuario: UsuarioSesion,
    @Contexto() ctx: ContextoPeticion,
  ) {
    const documento = await this.servicio.actualizar(id, dto, usuario);
    await this.auditoria.registrar(ctx, {
      accion: 'DOCUMENTO_ACTUALIZADO',
      entidad: 'documento',
      entidadId: id,
      detalle: { nombre: documento.nombreOriginal, cambios: { ...dto } },
    });
    return documento;
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Mandar un documento a la papelera', description: 'Solo el jefe o ADMIN.' })
  @ApiForbiddenResponse({ description: 'Solo el jefe del departamento o ADMIN' })
  async eliminar(
    @Param('id', ParseUUIDPipe) id: string,
    @UsuarioActual() usuario: UsuarioSesion,
    @Contexto() ctx: ContextoPeticion,
  ) {
    const documento = await this.servicio.eliminar(id, usuario);
    await this.auditoria.registrar(ctx, {
      accion: 'DOCUMENTO_ELIMINADO',
      entidad: 'documento',
      entidadId: id,
      detalle: { nombre: documento.nombreOriginal },
    });
    return { ok: true };
  }

  @Post(':id/restaurar')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Restaurar un documento de la papelera' })
  @ApiForbiddenResponse({ description: 'Solo administradores' })
  @ApiConflictResponse({ description: 'Su carpeta está en la papelera' })
  async restaurar(@Param('id', ParseUUIDPipe) id: string, @Contexto() ctx: ContextoPeticion) {
    const documento = await this.servicio.restaurar(id);
    await this.auditoria.registrar(ctx, {
      accion: 'DOCUMENTO_RESTAURADO',
      entidad: 'documento',
      entidadId: id,
      detalle: { nombre: documento.nombreOriginal },
    });
    return { ok: true };
  }
}