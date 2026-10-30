import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, Min } from 'class-validator';
import { ACCIONES, type Accion } from '../registro-auditoria.entity';

// Quita espacios; si queda vacío, cuenta como "no enviado"
const limpiar = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const limpio = value.trim();
  return limpio === '' ? undefined : limpio;
};

export class BuscarAuditoriaDto {
  @ApiPropertyOptional({ description: 'Parte del correo del usuario', example: 'ana' })
  @IsOptional()
  @Transform(limpiar)
  @IsString()
  @Length(2, 254)
  usuario?: string;

  @ApiPropertyOptional({ enum: [...ACCIONES], description: 'Tipo de acción' })
  @IsOptional()
  @IsIn(ACCIONES)
  accion?: Accion;

  @ApiPropertyOptional({ description: 'Sobre qué fue la acción', example: 'factura' })
  @IsOptional()
  @Transform(limpiar)
  @IsString()
  @Length(1, 50)
  entidad?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Id del registro (por ejemplo, de la factura)' })
  @IsOptional()
  @IsUUID()
  entidadId?: string;

  @ApiPropertyOptional({ format: 'date', example: '2026-10-01', description: 'Desde (incluido, hora de Honduras)' })
  @IsOptional()
  @IsDateString({ strict: true })
  desde?: string;

  @ApiPropertyOptional({ format: 'date', example: '2026-10-31', description: 'Hasta (incluido, hora de Honduras)' })
  @IsOptional()
  @IsDateString({ strict: true })
  hasta?: string;

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  pagina: number = 1;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 25 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  porPagina: number = 25;
}