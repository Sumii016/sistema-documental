import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, Length } from 'class-validator';

const recortar = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class ActualizarDepartamentoDto {
  @ApiPropertyOptional({ example: 'Contabilidad General' })
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @Length(2, 100)
  nombre?: string;

  @ApiPropertyOptional({ description: 'false = desactivado: nadie entra salvo ADMIN' })
  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}