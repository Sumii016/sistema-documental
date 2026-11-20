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
  Query,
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
import {
  Contexto,
  type ContextoPeticion,
} from '../auditoria/contexto-peticion.decorator';
import { Roles } from '../auth/roles.decorator';
import type { UsuarioSesion } from '../auth/sesion-usuario';
import { UsuarioActual } from '../auth/usuario-actual.decorator';
import { CarpetasService } from './carpetas.service';
import {
  ContenidoCarpetaDto,
  CrearCarpetaDto,
  MoverCarpetaDto,
  PapeleraDto,
  RenombrarCarpetaDto,
} from './dto/carpeta.dto';

@ApiTags('Carpetas')
@ApiNotFoundResponse({ description: 'No existe o es de otro departamento' })
@Controller('carpetas')
export class CarpetasController {
  constructor(
    private readonly servicio: CarpetasService,
    private readonly auditoria: AuditoriaService,
  ) {}

  // las rutas fijas (contenido, papelera) van ANTES de las que llevan :id

  @Get('contenido')
  @ApiOperation({
    summary: 'Abrir una carpeta (o la raíz del departamento)',
    description: 'Devuelve la ruta (migas de pan) y las subcarpetas. Cualquier miembro.',
  })
  @ApiOkResponse({ description: '{ departamento, carpeta, ruta, carpetas }' })
  contenido(@Query() q: ContenidoCarpetaDto, @UsuarioActual() usuario: UsuarioSesion) {
    return this.servicio.contenido(q.departamentoId, q.carpetaId, usuario);
  }

  @Get('papelera')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Carpetas en la papelera (las de arriba de cada borrado)' })
  @ApiForbiddenResponse({ description: 'Solo administradores' })
  papelera(@Query() q: PapeleraDto) {
    return this.servicio.papelera(q.departamentoId);
  }

  @Post()
  @ApiOperation({ summary: 'Crear una carpeta', description: 'Requiere permiso de crear carpetas.' })
  @ApiCreatedResponse({ description: 'Creada' })
  @ApiBadRequestResponse({ description: 'Nombre inválido (vacío, con / o \\)' })
  @ApiForbiddenResponse({ description: 'Su jefe no le permite crear carpetas' })
  @ApiConflictResponse({ description: 'Ya existe una con ese nombre en ese lugar' })
  async crear(
    @Body() dto: CrearCarpetaDto,
    @UsuarioActual() usuario: UsuarioSesion,
    @Contexto() ctx: ContextoPeticion,
  ) {
    const carpeta = await this.servicio.crear(dto, usuario);
    await this.auditoria.registrar(ctx, {
      accion: 'CARPETA_CREADA',
      entidad: 'carpeta',
      entidadId: carpeta.id,
      detalle: { nombre: carpeta.nombre, departamentoId: carpeta.departamentoId },
    });
    return carpeta;
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Renombrar una carpeta', description: 'Solo el jefe o ADMIN.' })
  @ApiOkResponse({ description: 'Renombrada' })
  @ApiForbiddenResponse({ description: 'Solo el jefe del departamento o ADMIN' })
  @ApiConflictResponse({ description: 'Ya existe una con ese nombre en ese lugar' })
  async renombrar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RenombrarCarpetaDto,
    @UsuarioActual() usuario: UsuarioSesion,
    @Contexto() ctx: ContextoPeticion,
  ) {
    const { carpeta, anterior } = await this.servicio.renombrar(id, dto.nombre, usuario);
    await this.auditoria.registrar(ctx, {
      accion: 'CARPETA_RENOMBRADA',
      entidad: 'carpeta',
      entidadId: id,
      detalle: { anterior, nuevo: carpeta.nombre },
    });
    return carpeta;
  }

  @Patch(':id/padre')
  @ApiOperation({
    summary: 'Mover una carpeta (con sus subcarpetas y documentos)',
    description:
      'A otra carpeta o a la raíz (padreId: null). En el mismo departamento: el jefe o ADMIN. ' +
      'A otro departamento (departamentoId): solo ADMIN.',
  })
  @ApiOkResponse({ description: '{ carpeta, carpetas, documentos, submodulosSinAsignar }' })
  @ApiBadRequestResponse({ description: 'Ya está ahí, o el destino está dentro de ella' })
  @ApiForbiddenResponse({ description: 'Solo el jefe o ADMIN; a otro departamento, solo ADMIN' })
  @ApiConflictResponse({ description: 'En el destino ya hay una carpeta con ese nombre, o archivos repetidos' })
  async mover(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MoverCarpetaDto,
    @UsuarioActual() usuario: UsuarioSesion,
    @Contexto() ctx: ContextoPeticion,
  ) {
    const r = await this.servicio.mover(id, dto.padreId, dto.departamentoId, usuario);
    await this.auditoria.registrar(ctx, {
      accion: 'CARPETA_MOVIDA',
      entidad: 'carpeta',
      entidadId: id,
      detalle: {
        nombre: r.carpeta.nombre,
        de: r.de,
        a: r.a,
        ...(r.deDepartamento !== r.aDepartamento && { deDepartamento: r.deDepartamento, aDepartamento: r.aDepartamento }),
        carpetas: r.carpetas,
        documentos: r.documentos,
      },
    });
    return {
      carpeta: r.carpeta,
      carpetas: r.carpetas,
      documentos: r.documentos,
      submodulosSinAsignar: r.submodulosSinAsignar,
    };
  }

  @Delete(':id')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Mandar una carpeta a la papelera',
    description: 'Se van con ella sus subcarpetas y documentos. Solo el jefe o ADMIN. ADMIN puede restaurar.',
  })
  @ApiOkResponse({ description: '{ carpetas, documentos }: cuántos se mandaron a la papelera' })
  @ApiForbiddenResponse({ description: 'Solo el jefe del departamento o ADMIN' })
  async eliminar(
    @Param('id', ParseUUIDPipe) id: string,
    @UsuarioActual() usuario: UsuarioSesion,
    @Contexto() ctx: ContextoPeticion,
  ) {
    const r = await this.servicio.eliminar(id, usuario);
    await this.auditoria.registrar(ctx, {
      accion: 'CARPETA_ELIMINADA',
      entidad: 'carpeta',
      entidadId: id,
      detalle: { nombre: r.carpeta.nombre, carpetas: r.carpetas, documentos: r.documentos },
    });
    return { carpetas: r.carpetas, documentos: r.documentos };
  }

  @Post(':id/restaurar')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Restaurar una carpeta de la papelera, con todo lo que se borró con ella' })
  @ApiOkResponse({ description: '{ carpetas, documentos }: cuántos se restauraron' })
  @ApiForbiddenResponse({ description: 'Solo administradores' })
  @ApiConflictResponse({ description: 'Su carpeta de arriba está borrada, o el nombre ya se usa' })
  async restaurar(
    @Param('id', ParseUUIDPipe) id: string,
    @Contexto() ctx: ContextoPeticion,
  ) {
    const r = await this.servicio.restaurar(id);
    await this.auditoria.registrar(ctx, {
      accion: 'CARPETA_RESTAURADA',
      entidad: 'carpeta',
      entidadId: id,
      detalle: { nombre: r.carpeta.nombre, carpetas: r.carpetas, documentos: r.documentos },
    });
    return { carpetas: r.carpetas, documentos: r.documentos };
  }
}