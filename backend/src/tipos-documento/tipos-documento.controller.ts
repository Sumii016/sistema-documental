import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { Contexto, type ContextoPeticion } from '../auditoria/contexto-peticion.decorator';
import { Roles } from '../auth/roles.decorator';
import type { UsuarioSesion } from '../auth/sesion-usuario';
import { UsuarioActual } from '../auth/usuario-actual.decorator';
import { ActualizarTipoDocumentoDto } from './dto/actualizar-tipo-documento.dto';
import { ConfigurarTipoDto } from './dto/configurar-tipo.dto';
import { CrearTipoDocumentoDto } from './dto/crear-tipo-documento.dto';
import { ActualizarModuloDto, CrearModuloDto } from './dto/modulo.dto';
import { TiposDocumentoService } from './tipos-documento.service';

@ApiTags('Tipos de documento')
@Controller('tipos-documento')
export class TiposDocumentoController {
  constructor(
    private readonly servicio: TiposDocumentoService,
    private readonly auditoria: AuditoriaService,
  ) {}

  // las rutas fijas (modulos) van ANTES de las que llevan :id

  @Get()
  @ApiOperation({ summary: 'Listar todos los tipos de documento (submódulos)' })
  @ApiOkResponse({ description: 'Lista ordenada por código; cada uno con su moduloId' })
  listar() {
    return this.servicio.listar();
  }

  // ---------- Modulos ----------

  @Get('modulos')
  @ApiOperation({
    summary: 'Módulos con sus submódulos (para el menú)',
    description: 'Solo los submódulos que la persona puede ver ("Otro" siempre). El ADMIN recibe todos.',
  })
  @ApiOkResponse({ description: '{ modulos: [{ id, nombre, orden, activo, tipos: [...] }], sueltos: [...] }' })
  arbol(@UsuarioActual() usuario: UsuarioSesion) {
    return this.servicio.arbol(usuario);
  }

  @Post('modulos')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Crear un módulo' })
  @ApiCreatedResponse({ description: 'Creado' })
  @ApiForbiddenResponse({ description: 'Solo administradores' })
  @ApiConflictResponse({ description: 'Ya existe un módulo con ese nombre' })
  async crearModulo(@Body() dto: CrearModuloDto, @Contexto() ctx: ContextoPeticion) {
    const modulo = await this.servicio.crearModulo(dto);
    await this.auditoria.registrar(ctx, {
      accion: 'MODULO_CREADO',
      entidad: 'modulo',
      entidadId: String(modulo.id),
      detalle: { nombre: modulo.nombre },
    });
    return modulo;
  }

  @Patch('modulos/:id')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Renombrar, reordenar o activar/desactivar un módulo' })
  @ApiOkResponse({ description: 'Actualizado' })
  @ApiForbiddenResponse({ description: 'Solo administradores' })
  @ApiNotFoundResponse({ description: 'No existe' })
  @ApiConflictResponse({ description: 'Ya existe un módulo con ese nombre' })
  async actualizarModulo(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ActualizarModuloDto,
    @Contexto() ctx: ContextoPeticion,
  ) {
    const modulo = await this.servicio.actualizarModulo(id, dto);
    await this.auditoria.registrar(ctx, {
      accion: 'MODULO_ACTUALIZADO',
      entidad: 'modulo',
      entidadId: String(id),
      detalle: { nombre: modulo.nombre, cambios: { ...dto } },
    });
    return modulo;
  }

  // ---------- Tipos de documento ----------

  @Get(':id')
  @ApiOperation({ summary: 'Obtener un tipo de documento' })
  @ApiOkResponse({ description: 'El tipo de documento' })
  @ApiBadRequestResponse({ description: 'El id no es un número' })
  @ApiNotFoundResponse({ description: 'No existe' })
  obtener(@Param('id', ParseIntPipe) id: number) {
    return this.servicio.obtener(id);
  }

  @Post()
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Crear un tipo de documento (submódulo)' })
  @ApiCreatedResponse({ description: 'Creado' })
  @ApiForbiddenResponse({ description: 'Solo administradores' })
  @ApiConflictResponse({ description: 'Ya existe ese código' })
  async crear(@Body() datos: CrearTipoDocumentoDto, @Contexto() ctx: ContextoPeticion) {
    const tipo = await this.servicio.crear(datos);
    await this.auditoria.registrar(ctx, {
      accion: 'SUBMODULO_CREADO',
      entidad: 'submodulo',
      entidadId: String(tipo.id),
      detalle: { nombre: tipo.nombre, codigo: tipo.codigo },
    });
    return tipo;
  }

  @Patch(':id')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Cambiar nombre, módulo, o activar/desactivar', description: 'El código no se cambia.' })
  @ApiOkResponse({ description: 'Actualizado' })
  @ApiBadRequestResponse({ description: 'Datos inválidos o cuerpo vacío' })
  @ApiForbiddenResponse({ description: 'Solo administradores' })
  @ApiNotFoundResponse({ description: 'No existe' })
  async actualizar(
    @Param('id', ParseIntPipe) id: number,
    @Body() datos: ActualizarTipoDocumentoDto,
    @Contexto() ctx: ContextoPeticion,
  ) {
    const tipo = await this.servicio.actualizar(id, datos);
    await this.auditoria.registrar(ctx, {
      accion: 'SUBMODULO_ACTUALIZADO',
      entidad: 'submodulo',
      entidadId: String(id),
      detalle: { nombre: tipo.nombre, cambios: { ...datos } },
    });
    return tipo;
  }

  @Put(':id/configuracion')
  @Roles('ADMIN')
  @ApiOperation({
    summary: 'Campos propios del submódulo y palabras clave para reconocerlo',
    description:
      'Reemplaza la configuración completa. Hasta 15 campos (texto, número, fecha o RTN) y 20 pistas. ' +
      'Los documentos ya guardados no cambian.',
  })
  @ApiOkResponse({ description: 'El submódulo con su configuración nueva' })
  @ApiBadRequestResponse({ description: 'Datos inválidos o claves repetidas' })
  @ApiForbiddenResponse({ description: 'Solo administradores' })
  @ApiNotFoundResponse({ description: 'No existe' })
  async configurar(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ConfigurarTipoDto,
    @Contexto() ctx: ContextoPeticion,
  ) {
    const tipo = await this.servicio.configurar(id, dto);
    await this.auditoria.registrar(ctx, {
      accion: 'SUBMODULO_ACTUALIZADO',
      entidad: 'submodulo',
      entidadId: String(id),
      detalle: { nombre: tipo.nombre, cambios: { campos: tipo.campos, pistas: tipo.pistas } },
    });
    return tipo;
  }
}
