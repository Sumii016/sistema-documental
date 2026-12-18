import { ApiProperty } from '@nestjs/swagger';
import { IsUUID, Matches } from 'class-validator';

// UN solo dato: el No. SAP (ej. 10001223) o el No. de factura del proveedor (ej. INV/2026/0157).
// El sistema averigua cuál es.
// Cualquier letra, número o símbolo (- / . # , ( ) etc.), hasta 60, sin caracteres de control.
// Es seguro: a SAP va codificado en la dirección y a la base de datos como parámetro, nunca pegado al SQL.
const BUSCAR = /^(?=.*\S)[^\p{Cc}]{1,60}$/u;
const MENSAJE = 'Escriba el No. SAP o el No. de factura del proveedor';

/** "Traer de SAP": qué factura y a dónde van sus adjuntos (se pregunta cada vez) */
export class TraerDeSapDto {
  @ApiProperty({ example: '10001223', description: 'No. SAP o No. de factura del proveedor' })
  @Matches(BUSCAR, { message: MENSAJE })
  buscar!: string;

  @ApiProperty({ format: 'uuid', description: 'Departamento donde se guardan' })
  @IsUUID('all', { message: 'Elija el departamento' })
  departamentoId!: string;

  @ApiProperty({ example: 'FPR', description: 'Submódulo: FPR (proveedores, solo datos de SAP) o FAC (cliente, con lectura)' })
  @Matches(/^[A-Z0-9_-]{2,20}$/, { message: 'Elija el submódulo' })
  tipo!: string;
}

/** "Consultar": busca en el SGD (no en SAP) */
export class ConsultarSapDto {
  @ApiProperty({ example: 'INV/2026/0157', description: 'No. SAP o No. de factura del proveedor' })
  @Matches(BUSCAR, { message: MENSAJE })
  buscar!: string;
}