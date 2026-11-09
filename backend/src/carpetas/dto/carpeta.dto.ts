import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, IsUUID, Length, Matches } from 'class-validator';

const recortar = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

// las mismas reglas que el CHECK de la BD, para responder 400 con un mensaje claro
class NombreCarpeta {
  @ApiProperty({ example: '2026' })
  @Transform(recortar)
  @IsString()
  @Length(1, 100)
  @Matches(/^[^/\\]+$/, { message: 'El nombre no puede tener / ni \\' })
  nombre!: string;
}

export class CrearCarpetaDto extends NombreCarpeta {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  departamentoId!: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Sin padre = carpeta raíz del departamento' })
  @IsOptional()
  @IsUUID()
  padreId?: string;
}

export class RenombrarCarpetaDto extends NombreCarpeta {}

export class ContenidoCarpetaDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  departamentoId!: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Sin carpeta = raíz del departamento' })
  @IsOptional()
  @IsUUID()
  carpetaId?: string;
}

export class PapeleraDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  departamentoId?: string;
}