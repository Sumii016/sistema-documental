import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from '../auth/roles.decorator';
import { AuditoriaService } from './auditoria.service';
import { BuscarAuditoriaDto } from './dto/buscar-auditoria.dto';

@ApiTags('Auditoria')
@Roles('ADMIN')
@ApiForbiddenResponse({ description: 'Solo administradores' })
@Controller('auditoria')
export class AuditoriaController {
  constructor(private readonly servicio: AuditoriaService) {}

  @Get()
  @ApiOperation({
    summary: 'Buscar en el historial de actividad',
    description: 'Todos los filtros son opcionales. Del más reciente al más antiguo.',
  })
  @ApiOkResponse({ description: 'Página de resultados con total y totalPaginas' })
  @ApiBadRequestResponse({ description: 'Filtro inválido' })
  buscar(@Query() filtros: BuscarAuditoriaDto) {
    return this.servicio.buscar(filtros);
  }
}