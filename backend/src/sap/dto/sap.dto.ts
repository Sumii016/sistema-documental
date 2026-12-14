import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsUUID, Matches, Max, Min } from 'class-validator';

/** "Traer de SAP": el No. SAP y a dónde van sus adjuntos (se pregunta cada vez) */
export class TraerDeSapDto {
  @ApiProperty({ example: 10001223, description: 'No. SAP (docNum) de la factura' })
  @Type(() => Number)
  @IsInt({ message: 'Escriba el No. SAP (solo números)' })
  @Min(1)
  @Max(2_000_000_000)
  docNum!: number;

  @ApiProperty({ format: 'uuid', description: 'Departamento donde se guardan' })
  @IsUUID('all', { message: 'Elija el departamento' })
  departamentoId!: string;

  @ApiProperty({ example: 'FPR', description: 'Submódulo: FPR (proveedores, solo datos de SAP) o FAC (cliente, con lectura)' })
  @Matches(/^[A-Z0-9_-]{2,20}$/, { message: 'Elija el submódulo' })
  tipo!: string;
}

/** "Consultar": solo el No. SAP (busca en el SGD, no en SAP) */
export class ConsultarSapDto {
  @ApiProperty({ example: 10001223, description: 'No. SAP (docNum) de la factura' })
  @Type(() => Number)
  @IsInt({ message: 'Escriba el No. SAP (solo números)' })
  @Min(1)
  @Max(2_000_000_000)
  docNum!: number;
}