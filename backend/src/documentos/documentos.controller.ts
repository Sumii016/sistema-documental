import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  StreamableFile,
  UnprocessableEntityException,
  UploadedFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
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
import { LecturaService } from '../lectura/lectura.service';
import { DocumentosService } from './documentos.service';
import {
  ActualizarDocumentoDto,
  BuscarDocumentosDto,
  ClasificarDto,
  PorClasificarDto,
  ListarDocumentosDto,
  PapeleraDocumentosDto,
  SubirDocumentoConArchivoDto,
  SubirDocumentoDto,
  SubirLoteConArchivosDto,
  SubirLoteDto,
  MoverDocumentoDto,
} from './dto/documento.dto';
import { detectarTipoDocumento, disposicion, MIME_XLS, MIME_XLSX } from './tipos-archivo';

const MAX_BYTES = 20 * 1024 * 1024; // 20 MB, igual que el CHECK de la BD
/** Carga masiva: archivos por petición. 10 x 20 MB = 200 MB en memoria como máximo */
const MAX_POR_LOTE = 10;

@ApiTags('Documentos')
@ApiNotFoundResponse({ description: 'No existe o es de otro departamento' })
@ApiTooManyRequestsResponse({ description: 'Demasiadas peticiones; espere e intente de nuevo' })
@Controller('documentos')
export class DocumentosController {
  constructor(
    private readonly servicio: DocumentosService,
    private readonly auditoria: AuditoriaService,
    private readonly lectura: LecturaService,
  ) {}

  @Post('leer')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @UseInterceptors(
    FileInterceptor('archivo', { limits: { fileSize: MAX_BYTES, files: 1, fields: 0 } }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['archivo'],
      properties: { archivo: { type: 'string', format: 'binary' } },
    },
  })
  @ApiOperation({
    summary: 'Leer un documento y SUGERIR número, RTN, nombre y fecha',
    description:
      'No guarda nada: sirve para llenar el formulario antes de subir. ?tipo=FAC usa el lector exacto de Facturas Cliente (también código de cliente, vendedor, tipo de venta y OC). PDF con texto: inmediato. Escaneo: OCR, 2-10 s por página.',
  })
  @ApiOkResponse({ description: '{ campos, advertencias }' })
  @ApiBadRequestResponse({ description: 'Falta el archivo o el tipo no es válido' })
  async leer(
    @UploadedFile() archivo: Express.Multer.File | undefined,
    // submodulo elegido (FAC, FPR…) va en la URL (?tipo=FAC) porque el formulario solo acepta el archivo
    @Query('tipo') submodulo?: string,
  ) {
    if (!archivo || archivo.size === 0) throw new BadRequestException('Falta el archivo');
    const tipo = detectarTipoDocumento(archivo.buffer);
    if (!tipo) throw new BadRequestException('Solo se aceptan PDF, PNG, JPEG o Excel sin macros');
    if (tipo.mime === MIME_XLSX || tipo.mime === MIME_XLS) {
      return { campos: {}, datos: {}, advertencias: ['Los Excel no se leen automáticamente. Llene los datos a mano.'] };
    }
    try {
      // solo un codigo valido (2 a 10 letras) llega al lector, cualquier otra cosa se ignora
      const codigo = submodulo && /^[A-Z]{2,10}$/.test(submodulo) ? submodulo : undefined;
      return await this.lectura.leerCampos(archivo.buffer, tipo.mime, codigo);
    } catch {
      // sin detalles ni texto: son datos de clientes
      throw new UnprocessableEntityException('No se pudo leer el archivo. Llene los datos a mano.');
    }
  }

  @Post()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @UseInterceptors(
    FileInterceptor('archivo', { limits: { fileSize: MAX_BYTES, files: 1, fields: 15 } }), // +1: datos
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
      detalle: {
        nombre: documento.nombreOriginal,
        departamento: documento.departamento,
        aprobacion: documento.estadoAprobacion, // APROBADO si lo subió el jefe o ADMIN
      },
    });
    return documento;
  }

  @Post('lote')
  // 10 lotes por minuto = hasta 100 archivos por minuto por persona
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(
    FilesInterceptor('archivos', MAX_POR_LOTE, {
      limits: { fileSize: MAX_BYTES, files: MAX_POR_LOTE, fields: 3 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: SubirLoteConArchivosDto })
  @ApiOperation({
    summary: 'Carga masiva: varios archivos al mismo departamento, carpeta y submódulo',
    description:
      'Hasta 10 archivos por petición (20 MB cada uno). Cada archivo pasa por las mismas reglas que la subida normal. ' +
      'Responde cómo le fue a cada uno: SUBIDO, REPETIDO o ERROR. Facturas Cliente no: se suben una por una.',
  })
  @ApiCreatedResponse({ description: 'Resultado por archivo' })
  @ApiBadRequestResponse({ description: 'Sin archivos, más de 10, o submódulo no permitido' })
  @ApiForbiddenResponse({ description: 'Su jefe no le permite subir' })
  @ApiPayloadTooLargeResponse({ description: 'Algún archivo pasa de 20 MB' })
  async subirLote(
    @UploadedFiles() archivos: Express.Multer.File[] | undefined,
    @Body() dto: SubirLoteDto,
    @UsuarioActual() usuario: UsuarioSesion,
    @Contexto() ctx: ContextoPeticion,
  ) {
    if (!archivos || archivos.length === 0) throw new BadRequestException('Faltan los archivos');
    const resultados = await this.servicio.subirLote(archivos, dto, usuario);

    // cada documento subido queda en la auditoría, igual que si se subiera uno por uno
    for (const r of resultados) {
      if (!r.documento) continue;
      await this.auditoria.registrar(ctx, {
        accion: 'DOCUMENTO_SUBIDO',
        entidad: 'documento',
        entidadId: r.documento.id,
        detalle: {
          nombre: r.documento.nombreOriginal,
          departamento: r.documento.departamento,
          aprobacion: r.documento.estadoAprobacion,
          cargaMasiva: true,
        },
      });
    }
    // al navegador solo lo necesario: nombre, cómo le fue y el id para abrirlo
    return resultados.map((r) => ({
      nombre: r.nombre,
      estado: r.estado,
      mensaje: r.mensaje ?? null,
      documentoId: r.documento?.id ?? null,
    }));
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
      'q = número, RTN (14 dígitos) o parte del nombre del archivo. Filtros: formato (pdf, imagen, excel), tipo, fecha del documento (o de subida, si no tiene) desde 2021-01-01 hasta hoy.',
  })
  @ApiOkResponse({ description: 'Página de resultados' })
  @ApiBadRequestResponse({ description: 'Filtro inválido o fecha fuera de rango' })
  buscar(@Query() filtros: BuscarDocumentosDto, @UsuarioActual() usuario: UsuarioSesion) {
    return this.servicio.buscar(filtros, usuario);
  }

  @Get('resumen')
  @ApiOperation({ summary: 'Resumen para la página de Inicio (solo mis departamentos)' })
  @ApiOkResponse({ description: 'Conteos, documentos por día, por tipo y los 5 más recientes' })
  resumen(@UsuarioActual() usuario: UsuarioSesion) {
    return this.servicio.resumen(usuario);
  }

  @Get('tipos-venta')
  @ApiOperation({ summary: 'Tipos de venta de mis departamentos (filtro de Facturas Cliente)' })
  tiposVenta(@UsuarioActual() usuario: UsuarioSesion) {
    return this.servicio.tiposVenta(usuario);
  }

  @Get('papelera')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Documentos borrados uno por uno (los de una carpeta borrada vuelven con ella)' })
  @ApiForbiddenResponse({ description: 'Solo administradores' })
  papelera(@Query() q: PapeleraDocumentosDto) {
    return this.servicio.papelera(q.departamentoId);
  }

  @Get('por-clasificar')
  @ApiOperation({
    summary: 'Bandeja "Por clasificar"',
    description:
      'Documentos subidos como "Otro" a los que la lectura les reconoció otro tipo (contrato, expediente…). ' +
      'Solo de mis departamentos; no incluye Datos históricos.',
  })
  @ApiOkResponse({ description: 'Página de documentos, cada uno con tipoSugerido y motivoSugerencia' })
  porClasificar(@Query() filtros: PorClasificarDto, @UsuarioActual() usuario: UsuarioSesion) {
    return this.servicio.porClasificar(filtros, usuario);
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
  @ApiOperation({
    summary: 'Corregir número, RTN, nombre, fecha o tipo',
    description:
      'Jefe o ADMIN: directo, con justificación obligatoria. Quien lo subió: directo mientras no esté aprobado. ' +
      'Los demás: necesitan una solicitud de edición aprobada por el jefe (se usa una sola vez).',
  })
  @ApiBadRequestResponse({ description: 'Datos inválidos o falta la justificación' })
  @ApiForbiddenResponse({ description: 'Sin permiso de subir o sin solicitud de edición aprobada' })
  async actualizar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ActualizarDocumentoDto,
    @UsuarioActual() usuario: UsuarioSesion,
    @Contexto() ctx: ContextoPeticion,
  ) {
    const { documento, justificacion, solicitudId } = await this.servicio.actualizar(id, dto, usuario);
    const { justificacion: _j, ...cambios } = dto; // la justificación va aparte, no es un cambio
    await this.auditoria.registrar(ctx, {
      accion: 'DOCUMENTO_ACTUALIZADO',
      entidad: 'documento',
      entidadId: id,
      detalle: { nombre: documento.nombreOriginal, cambios, justificacion, solicitudId },
    });
    return documento;
  }

  @Patch(':id/carpeta')
  @ApiOperation({
    summary: 'Mover a otra carpeta del mismo departamento',
    description: 'carpetaId: null = la raíz. Requiere permiso de subir. No cambia de departamento.',
  })
  @ApiOkResponse({ description: 'El documento, ya en su nueva carpeta' })
  @ApiBadRequestResponse({ description: 'Ya está en esa carpeta' })
  @ApiForbiddenResponse({ description: 'Su jefe no le permite subir' })
  async mover(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MoverDocumentoDto,
    @UsuarioActual() usuario: UsuarioSesion,
    @Contexto() ctx: ContextoPeticion,
  ) {
    const r = await this.servicio.mover(id, dto.carpetaId, usuario);
    await this.auditoria.registrar(ctx, {
      accion: 'DOCUMENTO_MOVIDO',
      entidad: 'documento',
      entidadId: id,
      detalle: { nombre: r.documento.nombreOriginal, de: r.de, a: r.a },
    });
    return r.documento;
  }

  @Patch(':id/clasificacion')
  @ApiOperation({
    summary: 'Aceptar o descartar el tipo sugerido',
    description:
      'Solo documentos que están como "Otro". tipo = código del tipo (el sugerido u otro); null = descartar. ' +
      'Requiere permiso de subir y acceso a ese tipo. Al cambiar, se vuelve a leer con sus campos propios.',
  })
  @ApiOkResponse({ description: 'El documento' })
  @ApiConflictResponse({ description: 'Ya tiene su tipo' })
  @ApiForbiddenResponse({ description: 'Sin permiso de subir o sin acceso a ese tipo' })
  async clasificar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ClasificarDto,
    @UsuarioActual() usuario: UsuarioSesion,
    @Contexto() ctx: ContextoPeticion,
  ) {
    const r = await this.servicio.clasificar(id, dto.tipo, usuario);
    await this.auditoria.registrar(ctx, {
      accion: 'DOCUMENTO_CLASIFICADO',
      entidad: 'documento',
      entidadId: id,
      detalle: { nombre: r.documento.nombreOriginal, de: r.de, a: r.a ?? '(sugerencia descartada)' },
    });
    return r.documento;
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