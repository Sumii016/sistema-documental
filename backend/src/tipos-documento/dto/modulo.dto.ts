import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';

const recortar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CrearModuloDto {
  @ApiProperty({ example: 'Inventario', minLength: 2, maxLength: 100 })
  @Transform(recortar)
  @IsString()
  @Length(2, 100)
  nombre!: string;

  @ApiPropertyOptional({ description: 'Posición en el menú (menor = más arriba)', example: 5 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(999)
  orden?: number;
}

export class ActualizarModuloDto {
  @ApiPropertyOptional({ example: 'Inventarios', minLength: 2, maxLength: 100 })
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @Length(2, 100)
  nombre?: string;

  @ApiPropertyOptional({ example: 2 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(999)
  orden?: number;

  @ApiPropertyOptional({ description: 'false = desaparece del menú y de Subir; sus documentos se siguen viendo' })
  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}