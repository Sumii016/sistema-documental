import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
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
import { Throttle } from '@nestjs/throttler';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { Contexto, type ContextoPeticion } from '../auditoria/contexto-peticion.decorator';
import type { UsuarioSesion } from '../auth/sesion-usuario';
import { UsuarioActual } from '../auth/usuario-actual.decorator';
import { AprobacionesService } from './aprobaciones.service';
import { MotivoRechazoDto, PendientesDto, SolicitarEdicionDto } from './dto/documento.dto';

@ApiTags('Aprobaciones')
@ApiNotFoundResponse({ description: 'No existe o es de otro departamento' })
@Controller('aprobaciones')
export class AprobacionesController {
  constructor(
    private readonly servicio: AprobacionesService,
    private readonly auditoria: AuditoriaService,
  ) {}

  // ---------- Consultas ----------

  @Get('pendientes')
  @ApiOperation({
    summary: 'Bandeja del jefe: documentos y solicitudes de edición por revisar',
    description: 'Solo de los departamentos donde es jefe (ADMIN: todos).',
  })
  @ApiForbiddenResponse({ description: 'No es jefe de ese departamento' })
  pendientes(@Query() q: PendientesDto, @UsuarioActual() usuario: UsuarioSesion) {
    return this.servicio.pendientes(usuario, q.departamentoId);
  }

  @Get('conteo')
  @ApiOperation({ summary: 'Cuántas cosas esperan mi revisión (0 si no soy jefe)' })
  conteo(@UsuarioActual() usuario: UsuarioSesion) {
    return this.servicio.conteo(usuario);
  }

  @Get('mias')
  @ApiOperation({ summary: 'Mis documentos sin aprobar (y por qué se rechazaron) y mis solicitudes de edición' })
  mias(@UsuarioActual() usuario: UsuarioSesion) {
    return this.servicio.mias(usuario);
  }

  @Get('documentos/:id/edicion')
  @ApiOperation({ summary: '¿Puedo editar este documento? Mi última solicitud y si edito directo' })
  estadoEdicion(@Param('id', ParseUUIDPipe) id: string, @UsuarioActual() usuario: UsuarioSesion) {
    return this.servicio.estadoEdicion(id, usuario);
  }

  // ---------- Documentos nuevos ----------

  @Patch('documentos/:id/aprobar')
  @ApiOperation({ summary: 'Aprobar un documento subido (jefe del departamento o ADMIN)' })
  @ApiOkResponse({ description: 'Aprobado: ya lo ven todos los del departamento' })
  @ApiForbiddenResponse({ description: 'No es jefe de ese departamento' })
  @ApiConflictResponse({ description: 'Ya fue revisado' })
  async aprobarDocumento(
    @Param('id', ParseUUIDPipe) id: string,
    @UsuarioActual() usuario: UsuarioSesion,
    @Contexto() ctx: ContextoPeticion,
  ) {
    const r = await this.servicio.aprobarDocumento(id, usuario);
    await this.auditoria.registrar(ctx, {
      accion: 'DOCUMENTO_APROBADO',
      entidad: 'documento',
      entidadId: id,
      detalle: { nombre: r.nombre, departamentoId: r.departamentoId },
    });
    return { ok: true };
  }

  @Patch('documentos/:id/rechazar')
  @ApiOperation({ summary: 'Rechazar un documento subido, con motivo obligatorio' })
  @ApiBadRequestResponse({ description: 'Falta el motivo (5 a 500 caracteres)' })
  @ApiForbiddenResponse({ description: 'No es jefe de ese departamento' })
  @ApiConflictResponse({ description: 'Ya fue revisado' })
  async rechazarDocumento(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MotivoRechazoDto,
    @UsuarioActual() usuario: UsuarioSesion,
    @Contexto() ctx: ContextoPeticion,
  ) {
    const r = await this.servicio.rechazarDocumento(id, dto.motivo, usuario);
    await this.auditoria.registrar(ctx, {
      accion: 'DOCUMENTO_RECHAZADO',
      entidad: 'documento',
      entidadId: id,
      detalle: { nombre: r.nombre, departamentoId: r.departamentoId, motivo: dto.motivo },
    });
    return { ok: true };
  }

  @Post('documentos/:id/reenviar')
  @HttpCode(200)
  @ApiOperation({ summary: 'Quien lo subió lo manda otra vez al jefe, después de corregirlo' })
  @ApiConflictResponse({ description: 'Solo se reenvía un documento rechazado' })
  async reenviarDocumento(
    @Param('id', ParseUUIDPipe) id: string,
    @UsuarioActual() usuario: UsuarioSesion,
    @Contexto() ctx: ContextoPeticion,
  ) {
    const r = await this.servicio.reenviarDocumento(id, usuario);
    await this.auditoria.registrar(ctx, {
      accion: 'DOCUMENTO_REENVIADO',
      entidad: 'documento',
      entidadId: id,
      detalle: { nombre: r.nombre, departamentoId: r.departamentoId },
    });
    return { ok: true };
  }

  // ---------- Solicitudes de edición ----------

  @Post('solicitudes')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Pedir permiso para editar un documento aprobado, con justificación',
    description: 'Requiere permiso de subir en el departamento. Una solicitud abierta por documento.',
  })
  @ApiCreatedResponse({ description: 'Solicitud creada, espera al jefe' })
  @ApiBadRequestResponse({ description: 'Justificación muy corta, documento sin aprobar o es jefe' })
  @ApiConflictResponse({ description: 'Ya tiene una solicitud abierta para ese documento' })
  async solicitarEdicion(
    @Body() dto: SolicitarEdicionDto,
    @UsuarioActual() usuario: UsuarioSesion,
    @Contexto() ctx: ContextoPeticion,
  ) {
    const r = await this.servicio.solicitarEdicion(dto.documentoId, dto.justificacion, usuario);
    await this.auditoria.registrar(ctx, {
      accion: 'EDICION_SOLICITADA',
      entidad: 'documento',
      entidadId: r.documentoId,
      detalle: { nombre: r.nombre, solicitudId: r.id, justificacion: dto.justificacion },
    });
    return { id: r.id, estado: 'PENDIENTE' };
  }

  @Patch('solicitudes/:id/aprobar')
  @ApiOperation({ summary: 'Aprobar una solicitud de edición: el usuario podrá editar UNA vez' })
  @ApiForbiddenResponse({ description: 'No es jefe de ese departamento, o es su propia solicitud' })
  @ApiConflictResponse({ description: 'Ya fue revisada' })
  async aprobarSolicitud(
    @Param('id', ParseUUIDPipe) id: string,
    @UsuarioActual() usuario: UsuarioSesion,
    @Contexto() ctx: ContextoPeticion,
  ) {
    const r = await this.servicio.aprobarSolicitud(id, usuario);
    await this.auditoria.registrar(ctx, {
      accion: 'EDICION_APROBADA',
      entidad: 'documento',
      entidadId: r.documentoId,
      detalle: { nombre: r.nombre, solicitudId: id },
    });
    return { ok: true };
  }

  @Patch('solicitudes/:id/rechazar')
  @ApiOperation({ summary: 'Rechazar una solicitud de edición, con motivo obligatorio' })
  @ApiBadRequestResponse({ description: 'Falta el motivo (5 a 500 caracteres)' })
  @ApiForbiddenResponse({ description: 'No es jefe de ese departamento, o es su propia solicitud' })
  @ApiConflictResponse({ description: 'Ya fue revisada' })
  async rechazarSolicitud(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MotivoRechazoDto,
    @UsuarioActual() usuario: UsuarioSesion,
    @Contexto() ctx: ContextoPeticion,
  ) {
    const r = await this.servicio.rechazarSolicitud(id, dto.motivo, usuario);
    await this.auditoria.registrar(ctx, {
      accion: 'EDICION_RECHAZADA',
      entidad: 'documento',
      entidadId: r.documentoId,
      detalle: { nombre: r.nombre, solicitudId: id, motivo: dto.motivo },
    });
    return { ok: true };
  }
}