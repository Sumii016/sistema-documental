import { interpretarFacturaCliente } from './lector-factura-cliente';

// RTN de la empresa en las pruebas (en producción: EMPRESA_RTN en la configuración)
const RTN_PROPIO = '08019999000011';

/** Texto como lo saca el lector de PDF: columnas separadas por 2+ espacios */
function factura(numero: string, cliente: string, venta: string): string {
  return [
    'Distribuidora Ficticia S. A.',
    `RTN ${RTN_PROPIO}`,
    'CAI: 5C4046-2B0BA9-10E6E0-63BE03-09096D-01        Fecha límite de emisión: 09/24/2027',
    'Rango autorizado: Desde: 02800101-00000001        Hasta: 02800101-00005000',
    `Factura No: ${numero}        Sitio de entrega  Dia  Mes  Año`,
    'DANLIREP  4  12  2026',
    'Código de cliente  Nombre  RTN',
    cliente,
    'Vendido por  Tipo de venta  Orden de compra',
    'COPIA',
    venta,
    'Cantidad  Producto  Precio Unitario',
  ].join('\n');
}

describe('interpretarFacturaCliente', () => {
  it('lee todo el formato de la factura (número, fecha en 3 columnas, cliente y venta)', () => {
    const texto = factura(
      '000-001-01-00012345',
      '0000000000001  TALLER FICTICIO S.A.  08011999000202',
      'VENDEDOR PRUEBA  Contado  OC-2026-0215',
    );
    expect(interpretarFacturaCliente(texto, { rtnPropio: RTN_PROPIO }).campos).toEqual({
      numeroDocumento: '000-001-01-00012345',
      fechaDocumento: '2026-12-04',
      codigoCliente: '0000000000001',
      nombre: 'TALLER FICTICIO S.A.',
      rtn: '08011999000202',
      vendedor: 'VENDEDOR PRUEBA',
      tipoVenta: 'CONTADO',
      ordenCompra: 'OC-2026-0215',
    });
  });

  it('número con las 3 primeras partes juntas (02800101-00000436): toma el de "Factura No", no el del rango', () => {
    const texto = factura('02800101-00000436', '0703199600399  CLIENTE DE PRUEBA  07031996003995', 'Vendedor  Contado');
    expect(interpretarFacturaCliente(texto, { rtnPropio: RTN_PROPIO }).campos).toMatchObject({
      numeroDocumento: '02800101-00000436',
      fechaDocumento: '2026-12-04',
      rtn: '07031996003995',
    });
  });

  it('sin RTN del cliente (consumidor final): no toma el de la empresa y avisa', () => {
    const texto = factura('000-001-01-00012346', '0000000000002  CONSUMIDOR FINAL', 'Vendedor  Contado');
    const r = interpretarFacturaCliente(texto, { rtnPropio: RTN_PROPIO });
    expect(r.campos.rtn).toBeUndefined();
    expect(r.campos.nombre).toBe('CONSUMIDOR FINAL');
    expect(r.advertencias.some((a) => a.includes('RTN'))).toBe(true);
  });

  it('si no es una factura de cliente, avisa y no inventa el número', () => {
    const r = interpretarFacturaCliente('ORDEN DE COMPRA No. OC-2026-0153', { rtnPropio: RTN_PROPIO });
    expect(r.campos.numeroDocumento).toBeUndefined();
    expect(r.advertencias.length).toBeGreaterThan(0);
  });
});


it('vendedor largo: el tipo de venta quedó en la línea de abajo', () => {
  const texto = factura('02800101-00000437', '0000000000003  CLIENTE TRES  08011999000303', '-Ningún empleado del departamento de');
  const conTipoAbajo = texto.replace('-Ningún empleado del departamento de', '-Ningún empleado del departamento de\nContado');
  expect(interpretarFacturaCliente(conTipoAbajo, { rtnPropio: RTN_PROPIO }).campos).toMatchObject({
    vendedor: '-Ningún empleado del departamento de',
    tipoVenta: 'CONTADO',
  });
});