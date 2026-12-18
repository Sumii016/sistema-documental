import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';
import { recortar } from '../../comun/transformar';

export class BuscarCandidatosDto {
  @ApiProperty({ description: 'Parte del nombre o del correo (mínimo 2 letras)', example: 'ana' })
  @Transform(recortar)
  @IsString()
  @Length(2, 100)
  q!: string;
}