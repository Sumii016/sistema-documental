import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, IsUUID, Length, Matches, ValidateIf } from 'class-validator';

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


export class MoverCarpetaDto {
  @ApiProperty({
    format: 'uuid',
    nullable: true,
    description: 'Carpeta destino. null = la raíz del departamento destino.',
  })
  // hay que mandarlo siempre: un cuerpo vacío NO la mueve a la raíz por accidente
  @ValidateIf((o: MoverCarpetaDto) => o.padreId !== null)
  @IsUUID()
  padreId!: string | null;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Solo ADMIN: otro departamento. Sin esto = el mismo departamento.',
  })
  @IsOptional()
  @IsUUID()
  departamentoId?: string;
}