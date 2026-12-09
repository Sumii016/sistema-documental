import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiBadRequestResponse, ApiForbiddenResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { Contexto, type ContextoPeticion } from '../auditoria/contexto-peticion.decorator';
import { Roles } from '../auth/roles.decorator';
import type { UsuarioSesion } from '../auth/sesion-usuario';
import { UsuarioActual } from '../auth/usuario-actual.decorator';
import { EtiquetasLecturaDto } from './dto/etiquetas-lectura.dto';
import { EtiquetasLecturaService } from './etiquetas-lectura.service';

@ApiTags('Lectura')
@ApiForbiddenResponse({ description: 'Solo administradores' })
@Roles('ADMIN')
@Controller('lectura')
export class LecturaController {
  constructor(
    private readonly etiquetas: EtiquetasLecturaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  @Get('etiquetas')
  @ApiOperation({ summary: 'Etiquetas extra con las que se leen todos los documentos' })
  @ApiOkResponse({ description: '{ nombre: [...], numero: [...], fecha: [...] }' })
  obtener() {
    return this.etiquetas.obtener();
  }

  @Put('etiquetas')
  @ApiOperation({
    summary: 'Cambiar las etiquetas extra de lectura',
    description: 'Reemplaza las 3 listas (hasta 30 cada una). Aplica a los documentos que se lean desde ahora.',
  })
  @ApiOkResponse({ description: 'Las etiquetas guardadas' })
  @ApiBadRequestResponse({ description: 'Datos inválidos' })
  async guardar(
    @Body() dto: EtiquetasLecturaDto,
    @UsuarioActual() usuario: UsuarioSesion,
    @Contexto() ctx: ContextoPeticion,
  ) {
    const guardadas = await this.etiquetas.guardar(dto, usuario.id);
    await this.auditoria.registrar(ctx, {
      accion: 'AJUSTES_LECTURA_CAMBIADOS',
      entidad: 'ajustes',
      detalle: { etiquetas: guardadas },
    });
    return guardadas;
  }
}
