import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, Length, Matches, Min } from 'class-validator';

export class CrearTipoDocumentoDto {
  @ApiProperty({
    example: 'FPR',
    description: 'Código corto: 2 a 10 letras MAYÚSCULAS, sin espacios. No se puede cambiar después.',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @Matches(/^[A-Z]{2,10}$/, { message: 'El código debe tener de 2 a 10 letras, sin espacios ni números' })
  codigo!: string;

  @ApiProperty({ example: 'Facturas Proveedores', minLength: 2, maxLength: 100 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(2, 100)
  nombre!: string;

  @ApiPropertyOptional({ description: 'Módulo al que pertenece. Sin módulo: aparece suelto en el menú.', example: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  moduloId?: number;
}