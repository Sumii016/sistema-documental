import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsString,
  Length,
  Matches,
  ValidateNested,
} from 'class-validator';
import { MAX_CAMPOS, MAX_PISTAS, TIPOS_CAMPO, type TipoCampo } from '../campos';

const recortar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const recortarLista = ({ value }: { value: unknown }) =>
  Array.isArray(value) ? value.map((v) => (typeof v === 'string' ? v.trim() : v)).filter((v) => v !== '') : value;

export class CampoDto {
  @ApiProperty({ example: 'numero_contrato', description: 'minúsculas, números y _ (no se cambia después)' })
  @Transform(recortar)
  @Matches(/^[a-z][a-z0-9_]{1,39}$/, { message: 'La clave solo lleva minúsculas, números y _ (ej. numero_contrato)' })
  clave!: string;

  @ApiProperty({ example: 'No. de contrato' })
  @Transform(recortar)
  @IsString()
  @Length(2, 60)
  etiqueta!: string;

  @ApiProperty({ enum: [...TIPOS_CAMPO] })
  @IsIn([...TIPOS_CAMPO], { message: 'El tipo de campo debe ser texto, numero, fecha o rtn' })
  tipo!: TipoCampo;

  @ApiProperty()
  @IsBoolean()
  obligatorio!: boolean;

  @ApiProperty({ example: ['Contrato No.', 'No. de contrato'], description: 'Cómo viene escrito en el papel (hasta 5)' })
  @Transform(recortarLista)
  @IsArray()
  @ArrayMaxSize(5)
  @IsString({ each: true })
  @Length(2, 60, { each: true })
  comoAparece!: string[];
}

/** Lo que el ADMIN configura de un submódulo: sus campos y sus pistas */
export class ConfigurarTipoDto {
  @ApiProperty({ type: [CampoDto] })
  @IsArray()
  @ArrayMaxSize(MAX_CAMPOS)
  @ValidateNested({ each: true })
  @Type(() => CampoDto)
  campos!: CampoDto[];

  @ApiProperty({ example: ['CONTRATO DE', 'LAS PARTES', 'CLÁUSULA'], description: 'Palabras que casi siempre trae' })
  @Transform(recortarLista)
  @IsArray()
  @ArrayMaxSize(MAX_PISTAS)
  @IsString({ each: true })
  @Length(2, 60, { each: true })
  pistas!: string[];
}
