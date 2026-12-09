import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsString, Length } from 'class-validator';

const MAX = 30;
const recortarLista = ({ value }: { value: unknown }) =>
  Array.isArray(value) ? value.map((v) => (typeof v === 'string' ? v.trim() : v)).filter((v) => v !== '') : value;

/** Etiquetas extra para leer TODOS los documentos (Admin -> Lectura) */
export class EtiquetasLecturaDto {
  @ApiProperty({ example: ['Arrendador', 'Solicitante', 'Entre las partes'], description: 'Persona o empresa' })
  @Transform(recortarLista)
  @IsArray()
  @ArrayMaxSize(MAX)
  @IsString({ each: true })
  @Length(2, 60, { each: true })
  nombre!: string[];

  @ApiProperty({ example: ['Expediente', 'Folio'], description: 'Número del documento' })
  @Transform(recortarLista)
  @IsArray()
  @ArrayMaxSize(MAX)
  @IsString({ each: true })
  @Length(2, 60, { each: true })
  numero!: string[];

  @ApiProperty({ example: ['Fecha de firma'], description: 'Fecha del documento' })
  @Transform(recortarLista)
  @IsArray()
  @ArrayMaxSize(MAX)
  @IsString({ each: true })
  @Length(2, 60, { each: true })
  fecha!: string[];
}
