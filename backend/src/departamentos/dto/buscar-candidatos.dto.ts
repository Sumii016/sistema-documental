import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';

export class BuscarCandidatosDto {
  @ApiProperty({ description: 'Parte del nombre o del correo (mínimo 2 letras)', example: 'ana' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(2, 100)
  q!: string;
}