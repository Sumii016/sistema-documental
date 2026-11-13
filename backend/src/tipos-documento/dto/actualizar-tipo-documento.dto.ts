import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, IsString, Length, Min, ValidateIf } from 'class-validator';

/** el codigo NO se cambia: los documentos guardados y los enlaces (/modulos/FPR) lo usan */
export class ActualizarTipoDocumentoDto {
  @ApiPropertyOptional({ example: 'Facturas de Proveedores', minLength: 2, maxLength: 100 })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(2, 100)
  nombre?: string;

  @ApiPropertyOptional({ description: 'false = desaparece del menú y de Subir; sus documentos se siguen viendo' })
  @IsOptional()
  @IsBoolean()
  activo?: boolean;

  @ApiPropertyOptional({ nullable: true, description: 'Otro módulo, o null para dejarlo suelto en el menú', example: 2 })
  @IsOptional()
  @ValidateIf((o: ActualizarTipoDocumentoDto) => o.moduloId !== null)
  @IsInt()
  @Min(1)
  moduloId?: number | null;
}