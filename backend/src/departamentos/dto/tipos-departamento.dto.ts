import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsInt, Min } from 'class-validator';

// Los submódulos que maneja un departamento (los asigna el ADMIN). Reemplaza la lista anterior.
export class TiposDepartamentoDto {
  @ApiProperty({ type: [Number], example: [1, 7], description: 'Ids de los tipos de documento. [] = ninguno (solo "Otro").' })
  @IsArray()
  @ArrayMaxSize(200)
  @IsInt({ each: true })
  @Min(1, { each: true })
  tipoIds!: number[];
}
