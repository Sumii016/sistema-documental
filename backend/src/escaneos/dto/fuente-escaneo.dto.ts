import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, IsUUID, Length, Matches, ValidateIf } from 'class-validator';

const recortar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CrearFuenteEscaneoDto {
  @ApiProperty({ example: 'Xerox Finanzas (San Pedro Sula)' })
  @Transform(recortar)
  @IsString()
  @Length(2, 100)
  nombre!: string;

  @ApiProperty({ example: 'xerox-finanzas', description: 'minúsculas, números, - y _ (no se cambia después)' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @Matches(/^[a-z0-9][a-z0-9_-]{1,59}$/, {
    message: 'La subcarpeta solo lleva minúsculas, números, - y _ (ej. xerox-finanzas)',
  })
  subcarpeta!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  departamentoId!: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true, description: 'null = la raíz del departamento' })
  @IsOptional()
  @ValidateIf((o: CrearFuenteEscaneoDto) => o.carpetaId !== null)
  @IsUUID()
  carpetaId?: string | null;
}

/** La subcarpeta no se cambia: es la que está configurada en la impresora */
export class ActualizarFuenteEscaneoDto {
  @ApiPropertyOptional({ example: 'Xerox Finanzas (SPS)' })
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @Length(2, 100)
  nombre?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  departamentoId?: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @ValidateIf((o: ActualizarFuenteEscaneoDto) => o.carpetaId !== null)
  @IsUUID()
  carpetaId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}
