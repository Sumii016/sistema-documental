import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsBoolean, IsInt, IsOptional, IsUUID, Min } from 'class-validator';

// Lo que se puede cambiar de un miembro. Todo opcional: solo se cambia lo que se envía.
export class PermisosMiembroDto {
  @ApiPropertyOptional({ description: 'Solo ADMIN puede nombrar o quitar jefes' })
  @IsOptional()
  @IsBoolean()
  esJefe?: boolean;

  @ApiPropertyOptional({ description: 'Por defecto: true' })
  @IsOptional()
  @IsBoolean()
  puedeSubir?: boolean;

  @ApiPropertyOptional({ description: 'Por defecto: true' })
  @IsOptional()
  @IsBoolean()
  puedeDescargar?: boolean;

  @ApiPropertyOptional({ description: 'Por defecto: false' })
  @IsOptional()
  @IsBoolean()
  puedeCrearCarpetas?: boolean;

  @ApiPropertyOptional({
    description: 'Por defecto: false. Aprueba o rechaza documentos y permisos de edición, como el jefe',
  })
  @IsOptional()
  @IsBoolean()
  puedeAprobar?: boolean;

  @ApiPropertyOptional({
    type: [Number],
    description: 'Submódulos (ids de tipos de documento) que ve en este departamento. Reemplaza la lista anterior. Deben ser del departamento.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsInt({ each: true })
  @Min(1, { each: true })
  tipoIds?: number[];
}

// agregar = a quien + los mismos permisos opcionales
export class AgregarMiembroDto extends PermisosMiembroDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  usuarioId!: string;
}