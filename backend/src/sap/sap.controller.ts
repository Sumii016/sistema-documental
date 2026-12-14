import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { UsuarioSesion } from '../auth/sesion-usuario';
import { UsuarioActual } from '../auth/usuario-actual.decorator';
import { ConsultarSapDto, TraerDeSapDto } from './dto/sap.dto';
import { SapService } from './sap.service';

@ApiTags('SAP')
@Controller('sap')
export class SapController {
  constructor(private readonly sap: SapService) {}

  @Get('estado')
  @ApiOperation({ summary: '¿Está configurada la conexión con SAP? (para mostrar "Traer de SAP" en el menú)' })
  @ApiOkResponse({ description: '{ conectado }' })
  estado() {
    return { conectado: this.sap.conectado() };
  }

  @Get('consultar')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({
    summary: '¿Ya está en el sistema lo de este No. SAP? (no consulta a SAP)',
    description: 'De departamentos donde la persona no está, solo se dice que existe, sin enlace ni ubicación.',
  })
  @ApiOkResponse({ description: '{ docNum, documentos: [{ id, archivo, departamento, carpeta, estadoAprobacion, subidoEn }] }' })
  consultar(@Query() dto: ConsultarSapDto, @UsuarioActual() usuario: UsuarioSesion) {
    return this.sap.consultar(dto.docNum, usuario);
  }

  @Post('traer')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Traer de SAP los adjuntos de un No. SAP',
    description:
      'Los guarda por aprobar en el departamento y submódulo elegidos, en la carpeta SAP › año › mes. ' +
      'Requiere permiso de subir en ese departamento y acceso a ese submódulo.',
  })
  @ApiOkResponse({ description: '{ existe, adjuntos: [{ archivo, estado, documentoId }] }' })
  @ApiServiceUnavailableResponse({ description: 'SAP no respondió o la conexión no está configurada' })
  traer(@Body() dto: TraerDeSapDto, @UsuarioActual() usuario: UsuarioSesion) {
    return this.sap.traer(dto, usuario);
  }
}