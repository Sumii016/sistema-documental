import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';

const recortar = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CrearDepartamentoDto {
  @ApiProperty({ example: 'Contabilidad' })
  @Transform(recortar)
  @IsString()
  @Length(2, 100)
  nombre!: string;
}