// sugiere el SUBMODULO de una factura segun lo que trae el texto
// solo SUGIERE: la persona lo ve preseleccionado y lo confirma (o lo cambia) antes de guardar
// funcion pura: no guarda ni registra nada (el texto es de clientes)

export interface Sugerencia {
  tipo: string; // codigo del submodulo
  motivo: string; // por que (se muestra a la persona)
}

export const FACTURA_CLIENTE = 'FAC';
export const FACTURA_PROVEEDOR = 'FPR';

// numero de factura del SAR: 000-001-01-00012345, o con las 3 primeras partes juntas: 00000101-00012345
const NUMERO_SAR = /\b\d{3}-?\d{3}-?\d{2}-\d{8}\b/;
const CODIGO_CLIENTE = /C[óo]digo\s+de\s+cliente/i;
const VENDIDO_POR = /Vendido\s+por/i;

/**
 * - Facturas Cliente: trae "Codigo de cliente" y "Vendido por", y el RTN de la empresa
 *   aparece ARRIBA de los datos del cliente (es quien emite la factura)
 * - Facturas Proveedores: tiene numero de factura del SAR pero no es una emitida por la empresa
 * - si no parece factura: undefined (no se sugiere nada)
 */
export function clasificarFactura(texto: string, opciones: { rtnPropio?: string } = {}): Sugerencia | undefined {
  const lineas = texto.replace(/\r/g, '').split('\n');
  const esFactura = NUMERO_SAR.test(texto) && /factura/i.test(texto);
  if (!esFactura) return undefined;

  const iCliente = lineas.findIndex((l) => CODIGO_CLIENTE.test(l));
  const traeVendedor = VENDIDO_POR.test(texto);

  // el RTN de la empresa aparece ANTES del bloque del cliente? -> la empresa la emitio
  const rtnPropio = opciones.rtnPropio?.replace(/\D/g, '');
  let emitidaPorEmpresa: boolean | undefined; // undefined = no se sabe (sin EMPRESA_RTN en .env)
  if (rtnPropio && rtnPropio.length === 14) {
    const iRtn = lineas.findIndex((l) => l.replace(/\D/g, '').includes(rtnPropio));
    emitidaPorEmpresa = iRtn >= 0 && iCliente >= 0 && iRtn < iCliente;
  }

  if (iCliente >= 0 && traeVendedor && emitidaPorEmpresa !== false) {
    return {
      tipo: FACTURA_CLIENTE,
      motivo:
        emitidaPorEmpresa === true
          ? 'la emite la empresa y trae "Código de cliente" y "Vendido por"'
          : 'trae "Código de cliente" y "Vendido por"',
    };
  }
  return {
    tipo: FACTURA_PROVEEDOR,
    motivo: 'tiene número de factura del SAR y no es una factura emitida por la empresa',
  };
}