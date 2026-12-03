import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { AuditoriaService } from '../auditoria/auditoria.service';
import {
  Contexto,
  type ContextoPeticion,
} from '../auditoria/contexto-peticion.decorator';
import { Roles } from '../auth/roles.decorator';
import type { UsuarioSesion } from '../auth/sesion-usuario';
import { UsuarioActual } from '../auth/usuario-actual.decorator';
import { DepartamentosService } from './departamentos.service';
import { ActualizarDepartamentoDto } from './dto/actualizar-departamento.dto';
import { BuscarCandidatosDto } from './dto/buscar-candidatos.dto';
import { CrearDepartamentoDto } from './dto/crear-departamento.dto';
import { AgregarMiembroDto, PermisosMiembroDto } from './dto/permisos-miembro.dto';
import { TiposDepartamentoDto } from './dto/tipos-departamento.dto';

@ApiTags('Departamentos')
@ApiNotFoundResponse({ description: 'No existe o no es de su departamento' })
@Controller('departamentos')
export class DepartamentosController {
  constructor(
    private readonly servicio: DepartamentosService,
    private readonly auditoria: AuditoriaService,
  ) {}

  // ---------- Para todos ----------

  // va ANTES de las rutas con : id, para que "mios" no se tome como un id
  @Get('mios')
  @ApiOperation({ summary: 'Mis departamentos y mis permisos en cada uno (para el menú)' })
  @ApiOkResponse({ description: 'Departamentos activos del usuario' })
  mios(@UsuarioActual() usuario: UsuarioSesion) {
    return this.servicio.mios(usuario);
  }

  // ---------- Solo ADMIN ----------

  @Get()
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Listar todos los departamentos (activos e inactivos)' })
  @ApiForbiddenResponse({ description: 'Solo administradores' })
  listar() {
    return this.servicio.listar();
  }

  @Post()
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Crear un departamento' })
  @ApiCreatedResponse({ description: 'Creado' })
  @ApiConflictResponse({ description: 'Ya existe uno con ese nombre' })
  @ApiForbiddenResponse({ description: 'Solo administradores' })
  async crear(@Body() dto: CrearDepartamentoDto, @Contexto() ctx: ContextoPeticion) {
    const departamento = await this.servicio.crear(dto);
    await this.auditoria.registrar(ctx, {
      accion: 'DEPARTAMENTO_CREADO',
      entidad: 'departamento',
      entidadId: departamento.id,
      detalle: { nombre: departamento.nombre },
    });
    return departamento;
  }

  @Patch(':id')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Renombrar o activar/desactivar un departamento' })
  @ApiOkResponse({ description: 'Actualizado' })
  @ApiBadRequestResponse({ description: 'Datos inválidos' })
  @ApiConflictResponse({ description: 'Ya existe uno con ese nombre' })
  @ApiForbiddenResponse({ description: 'Solo administradores' })
  async actualizar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ActualizarDepartamentoDto,
    @Contexto() ctx: ContextoPeticion,
  ) {
    const departamento = await this.servicio.actualizar(id, dto);
    await this.auditoria.registrar(ctx, {
      accion: 'DEPARTAMENTO_ACTUALIZADO',
      entidad: 'departamento',
      entidadId: id,
      detalle: { nombre: departamento.nombre, cambios: { ...dto } },
    });
    return departamento;
  }

  @Put(':id/tipos')
  @Roles('ADMIN')
  @ApiOperation({
    summary: 'Elegir los submódulos que maneja el departamento',
    description: 'Reemplaza la lista. Si se quita uno, también se les quita a los miembros que lo tenían. "Otro" no hace falta: lo ven todos.',
  })
  @ApiOkResponse({ description: 'Los submódulos del departamento' })
  @ApiBadRequestResponse({ description: 'Algún submódulo no existe' })
  @ApiForbiddenResponse({ description: 'Solo administradores' })
  async asignarTipos(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TiposDepartamentoDto,
    @Contexto() ctx: ContextoPeticion,
  ) {
    const tipos = await this.servicio.asignarTiposDelDepartamento(id, dto.tipoIds);
    await this.auditoria.registrar(ctx, {
      accion: 'DEPARTAMENTO_ACTUALIZADO',
      entidad: 'departamento',
      entidadId: id,
      detalle: { submodulos: tipos.map((t) => t.codigo) },
    });
    return tipos;
  }

  // ---------- ADMIN o jefe del departamento ----------

  @Get(':id/tipos')
  @ApiOperation({ summary: 'Submódulos que maneja el departamento (para asignarlos al equipo)' })
  @ApiForbiddenResponse({ description: 'Solo ADMIN o el jefe del departamento' })
  tipos(
    @Param('id', ParseUUIDPipe) id: string,
    @UsuarioActual() actual: UsuarioSesion,
  ) {
    return this.servicio.tiposDelDepartamento(id, actual);
  }

  @Get(':id/miembros')
  @ApiOperation({ summary: 'Personas del departamento y sus permisos' })
  @ApiForbiddenResponse({ description: 'Solo ADMIN o el jefe del departamento' })
  miembros(
    @Param('id', ParseUUIDPipe) id: string,
    @UsuarioActual() actual: UsuarioSesion,
  ) {
    return this.servicio.miembros(id, actual);
  }

  @Get(':id/candidatos')
  @ApiOperation({
    summary: 'Buscar usuarios activos para agregar al departamento',
    description: 'Devuelve máximo 20, solo id, nombre y correo.',
  })
  @ApiForbiddenResponse({ description: 'Solo ADMIN o el jefe del departamento' })
  candidatos(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() filtro: BuscarCandidatosDto,
    @UsuarioActual() actual: UsuarioSesion,
  ) {
    return this.servicio.candidatos(id, filtro.q, actual);
  }

  @Post(':id/miembros')
  @ApiOperation({
    summary: 'Agregar una persona al departamento',
    description: 'Por defecto puede subir y descargar, pero no crear carpetas ni aprobar. Solo ADMIN envía esJefe.',
  })
  @ApiCreatedResponse({ description: 'Agregada' })
  @ApiConflictResponse({ description: 'Ya pertenece al departamento' })
  @ApiForbiddenResponse({ description: 'Solo ADMIN o el jefe; solo ADMIN nombra jefes' })
  async agregar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AgregarMiembroDto,
    @UsuarioActual() actual: UsuarioSesion,
    @Contexto() ctx: ContextoPeticion,
  ) {
    const miembro = await this.servicio.agregar(id, dto, actual);
    await this.auditoria.registrar(ctx, {
      accion: 'MIEMBRO_AGREGADO',
      entidad: 'departamento',
      entidadId: id,
      detalle: { usuarioId: miembro.usuarioId, correo: miembro.correo, permisos: { ...dto } },
    });
    return miembro;
  }

  @Patch(':id/miembros/:usuarioId')
  @ApiOperation({ summary: 'Cambiar los permisos de una persona del departamento' })
  @ApiOkResponse({ description: 'Actualizado' })
  @ApiForbiddenResponse({ description: 'Solo ADMIN o el jefe; un jefe no cambia a otro jefe' })
  async actualizarMiembro(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('usuarioId', ParseUUIDPipe) usuarioId: string,
    @Body() dto: PermisosMiembroDto,
    @UsuarioActual() actual: UsuarioSesion,
    @Contexto() ctx: ContextoPeticion,
  ) {
    const miembro = await this.servicio.actualizarMiembro(id, usuarioId, dto, actual);
    await this.auditoria.registrar(ctx, {
      accion: 'MIEMBRO_ACTUALIZADO',
      entidad: 'departamento',
      entidadId: id,
      detalle: { usuarioId, correo: miembro.correo, cambios: { ...dto } },
    });
    return miembro;
  }

  @Delete(':id/miembros/:usuarioId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Quitar a una persona del departamento' })
  @ApiNoContentResponse({ description: 'Quitada' })
  @ApiForbiddenResponse({ description: 'Solo ADMIN o el jefe; un jefe no quita a otro jefe' })
  async quitar(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('usuarioId', ParseUUIDPipe) usuarioId: string,
    @UsuarioActual() actual: UsuarioSesion,
    @Contexto() ctx: ContextoPeticion,
  ): Promise<void> {
    await this.servicio.quitar(id, usuarioId, actual);
    await this.auditoria.registrar(ctx, {
      accion: 'MIEMBRO_QUITADO',
      entidad: 'departamento',
      entidadId: id,
      detalle: { usuarioId },
    });
  }
}