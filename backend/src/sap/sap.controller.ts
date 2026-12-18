import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Contexto, type ContextoPeticion } from '../auditoria/contexto-peticion.decorator';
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
    summary: '¿Ya está en el sistema? Por No. SAP o No. de factura del proveedor, un solo dato (no consulta a SAP)',
    description: 'De lo que la persona no puede ver, solo se dice que existe, sin enlace ni ubicación.',
  })
  @ApiOkResponse({ description: '{ buscado, documentos: [{ id, archivo, departamento, carpeta, estadoAprobacion, subidoEn, docNum, facturaProveedor }] }' })
  consultar(@Query() dto: ConsultarSapDto, @UsuarioActual() usuario: UsuarioSesion) {
    return this.sap.consultar(dto, usuario);
  }

  @Post('traer')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Traer de SAP los adjuntos, por No. SAP o No. de factura del proveedor (un solo dato)',
    description:
      'Los guarda por aprobar en el departamento y submódulo elegidos, en la carpeta SAP › año › mes. ' +
      'Requiere permiso de subir en ese departamento y acceso a ese submódulo.',
  })
  @ApiOkResponse({ description: '{ existe, facturas: [{ docNum, facturaProveedor, proveedor, adjuntos: [{ archivo, estado, documentoId }] }] }' })
  @ApiServiceUnavailableResponse({ description: 'SAP no respondió o la conexión no está configurada' })
  traer(
    @Body() dto: TraerDeSapDto,
    @UsuarioActual() usuario: UsuarioSesion,
    @Contexto() ctx: ContextoPeticion,
  ) {
    return this.sap.traer(dto, usuario, ctx);
  }
}