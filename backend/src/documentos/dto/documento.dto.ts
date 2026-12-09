import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, Length, Matches, Max, Min, ValidateIf } from 'class-validator';
import { type Formato, NOMBRES_FORMATO } from '../tipos-archivo';

// '' (campo vacio del formulario) = no enviado
const limpiar = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const l = value.trim();
  return l === '' ? undefined : l;
};
// rtn: se aceptan guiones o espacios, se guardan solo los 14 digitos
const soloDigitos = ({ value }: { value: unknown }) => {
  const l = limpiar({ value });
  return typeof l === 'string' ? l.replace(/[\s-]/g, '') : l;
};
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
// campos propios del submódulo: en un formulario con archivo llegan como texto JSON
const MAX_JSON = 5_000;
const objetoJson = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  if (!value.trim()) return undefined;
  if (value.length > MAX_JSON) return value; // demasiado grande: IsObject lo rechaza
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value; // no es JSON: IsObject lo rechaza con 400
  }
};

class DatosDocumento {
  @ApiPropertyOptional({ example: 'OTR', description: 'Código del tipo de documento. Por defecto: OTR (Otro)' })
  @IsOptional()
  @Transform(limpiar)
  @Matches(/^[A-Z0-9_-]{2,20}$/)
  tipo?: string;

  @ApiPropertyOptional({ example: '000-001-01-00001234' })
  @IsOptional()
  @Transform(limpiar)
  @IsString()
  @Length(1, 50)
  numeroDocumento?: string;

  @ApiPropertyOptional({ example: '08011999000001', description: '14 dígitos (se aceptan guiones)' })
  @IsOptional()
  @Transform(soloDigitos)
  @Matches(/^\d{14}$/, { message: 'El RTN debe tener 14 dígitos' })
  rtn?: string;

  @ApiPropertyOptional({ example: 'Taller de Prueba', description: 'Cliente, proveedor o beneficiario' })
  @IsOptional()
  @Transform(limpiar)
  @IsString()
  @Length(2, 150)
  nombre?: string;

  @ApiPropertyOptional({ example: '2026-11-02', description: 'Fecha que trae el documento' })
  @IsOptional()
  @Transform(limpiar)
  @Matches(FECHA, { message: 'fechaDocumento debe tener formato AAAA-MM-DD' })
  fechaDocumento?: string;

  @ApiPropertyOptional({ example: '0000000000001', description: 'Código del cliente' })
  @IsOptional()
  @Transform(limpiar)
  @IsString()
  @Length(1, 30)
  codigoCliente?: string;

  @ApiPropertyOptional({ description: 'Quién realizó la venta' })
  @IsOptional()
  @Transform(limpiar)
  @IsString()
  @Length(2, 100)
  vendedor?: string;

  @ApiPropertyOptional({ example: 'CONTADO' })
  @IsOptional()
  @Transform(limpiar)
  @IsString()
  @Length(2, 40)
  tipoVenta?: string;

  @ApiPropertyOptional({ example: 'OC-2026-0215', description: 'Solo si la factura la trae' })
  @IsOptional()
  @Transform(limpiar)
  @IsString()
  @Length(1, 50)
  ordenCompra?: string;

  @ApiPropertyOptional({
    example: { numero_contrato: 'C-2026-045', fecha_firma: '2026-03-15' },
    description: 'Campos propios del submódulo (los que configuró el ADMIN). Con archivo: como texto JSON',
  })
  @IsOptional()
  @Transform(objetoJson)
  @IsObject({ message: 'datos debe ser un objeto JSON' })
  datos?: Record<string, unknown>;
}

export class SubirDocumentoDto extends DatosDocumento {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  departamentoId!: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Sin carpeta = raíz del departamento' })
  @IsOptional()
  @Transform(limpiar)
  @IsUUID()
  carpetaId?: string;
}

// solo para que swagger muestre el boton de elegir archivo
export class SubirDocumentoConArchivoDto extends SubirDocumentoDto {
  @ApiProperty({ type: 'string', format: 'binary', description: 'PDF, PNG, JPEG o Excel (máx. 20 MB)' })
  archivo!: unknown;
}

/** Carga masiva: el MISMO departamento, carpeta y submódulo para todos los archivos del lote */
export class SubirLoteDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  departamentoId!: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Sin carpeta = raíz del departamento' })
  @IsOptional()
  @Transform(limpiar)
  @IsUUID()
  carpetaId?: string;

  @ApiPropertyOptional({ example: 'OTR', description: 'Submódulo de todos los archivos. Por defecto: OTR (Otro)' })
  @IsOptional()
  @Transform(limpiar)
  @Matches(/^[A-Z0-9_-]{2,20}$/)
  tipo?: string;
}

// solo para que swagger muestre el botón de elegir varios archivos
export class SubirLoteConArchivosDto extends SubirLoteDto {
  @ApiProperty({ type: 'array', items: { type: 'string', format: 'binary' }, description: 'Hasta 10 archivos de 20 MB' })
  archivos!: unknown[];
}

export class ActualizarDocumentoDto extends DatosDocumento {
  @ApiPropertyOptional({
    example: 'El número de factura se leyó mal en el escaneo',
    description:
      'Por qué se edita (10 a 500 letras). Obligatoria para el jefe y ADMIN. ' +
      'El miembro no la manda: se usa la de su solicitud aprobada.',
  })
  @IsOptional()
  @Transform(limpiar)
  @IsString()
  @Length(10, 500, { message: 'La justificación debe tener entre 10 y 500 caracteres' })
  justificacion?: string;
}

// ---------- Aprobaciones ----------

export class MotivoRechazoDto {
  @ApiProperty({ example: 'La factura está incompleta: falta la segunda página' })
  @Transform(limpiar)
  @IsString({ message: 'Escriba el motivo del rechazo' })
  @Length(5, 500, { message: 'El motivo debe tener entre 5 y 500 caracteres' })
  motivo!: string;
}

export class SolicitarEdicionDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  documentoId!: string;

  @ApiProperty({ example: 'El RTN del proveedor quedó con un dígito equivocado' })
  @Transform(limpiar)
  @IsString({ message: 'Escriba la justificación' })
  @Length(10, 500, { message: 'La justificación debe tener entre 10 y 500 caracteres' })
  justificacion!: string;
}

export class PendientesDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Sin departamento = todos los que dirijo' })
  @IsOptional()
  @IsUUID()
  departamentoId?: string;
}

class Paginacion {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  pagina: number = 1;

  @ApiPropertyOptional({ default: 25, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  porPagina: number = 25;
}

export class ListarDocumentosDto extends Paginacion {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  departamentoId!: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Sin carpeta = raíz del departamento' })
  @IsOptional()
  @IsUUID()
  carpetaId?: string;
}

export class BuscarDocumentosDto extends Paginacion {
  @ApiPropertyOptional({ description: 'Número, RTN (14 dígitos), nombre del cliente/proveedor o parte del nombre del archivo' })
  @IsOptional()
  @Transform(limpiar)
  @IsString()
  @Length(1, 100)
  q?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Sin departamento = todos los míos' })
  @IsOptional()
  @IsUUID()
  departamentoId?: string;

  @ApiPropertyOptional({ enum: NOMBRES_FORMATO })
  @IsOptional()
  @IsIn(NOMBRES_FORMATO)
  formato?: Formato;

  @ApiPropertyOptional({ example: 'FAC', description: 'Código del tipo. FAC = el módulo de Facturas' })
  @IsOptional()
  @Matches(/^[A-Z0-9_-]{2,20}$/)
  tipo?: string;

  @ApiPropertyOptional({ example: 'FAC', description: 'Todos MENOS este tipo' })
  @IsOptional()
  @Matches(/^[A-Z0-9_-]{2,20}$/)
  excluirTipo?: string;

  @ApiPropertyOptional({ example: 'CONTADO', description: 'Facturas Cliente: solo este tipo de venta' })
  @IsOptional()
  @Transform(limpiar)
  @IsString()
  @Length(1, 40)
  tipoVenta?: string;

  @ApiPropertyOptional({ example: 1, description: 'Id del módulo: todos sus submódulos (tipos)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  modulo?: number;

  @ApiPropertyOptional({ example: '2026-01-01', description: 'Fecha de subida, desde 2026-01-01' })
  @IsOptional()
  @Matches(FECHA, { message: 'desde debe tener formato AAAA-MM-DD' })
  desde?: string;

  @ApiPropertyOptional({ example: '2026-12-31', description: 'Fecha de subida, hasta hoy' })
  @IsOptional()
  @Matches(FECHA, { message: 'hasta debe tener formato AAAA-MM-DD' })
  hasta?: string;
}

/** Bandeja "Por clasificar" (paginada, opcional por departamento) */
export class PorClasificarDto extends Paginacion {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  departamentoId?: string;
}

/** Aceptar la sugerencia (o elegir otro tipo), o descartarla (tipo: null) */
export class ClasificarDto {
  @ApiProperty({ nullable: true, example: 'CON', description: 'Código del tipo. null = descartar la sugerencia' })
  // hay que mandarlo siempre: un cuerpo vacío no hace nada por accidente
  @ValidateIf((o: ClasificarDto) => o.tipo !== null)
  @Matches(/^[A-Z0-9_-]{2,20}$/)
  tipo!: string | null;
}

export class PapeleraDocumentosDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  departamentoId?: string;
}

export class MoverDocumentoDto {
  @ApiProperty({
    format: 'uuid',
    nullable: true,
    description: 'Carpeta destino, del MISMO departamento. null = la raíz del departamento.',
  })
  // hay que mandarlo siempre: un cuerpo vacio NO mueve a la raiz por accidente
  @ValidateIf((o: MoverDocumentoDto) => o.carpetaId !== null)
  @IsUUID()
  carpetaId!: string | null;
}