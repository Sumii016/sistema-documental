import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsUUID } from 'class-validator';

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
}

// agregar = a quien + los mismos permisos opcionales
export class AgregarMiembroDto extends PermisosMiembroDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  usuarioId!: string;
}