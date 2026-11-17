import { clasificarFactura } from './clasificador';

const EMPRESA = '08011999000101';

const CLIENTE = [
  'Distribuidora Ficticia S.A.',
  `RTN ${EMPRESA}`,
  'Rango autorizado: Desde: 000-001-01-00000001  Hasta: 000-001-01-00099999',
  'Factura No: 000-001-01-00012345',
  'Código de cliente  Nombre  RTN',
  '0000000000001  TALLER FICTICIO  08011999000202',
  'Vendido por  Tipo de venta  Orden de compra',
  'JUAN PEREZ  CONTADO',
].join('\n');

const PROVEEDOR = [
  'Repuestos Imaginarios S.A.',
  'RTN 08011999000303',
  'FACTURA 000-002-01-00007810',
  'Código de cliente  Nombre  RTN', // muchos proveedores tambien lo traen
  `C-0042  Distribuidora Ficticia S.A.  ${EMPRESA}`,
  'Vendido por: Ana Lopez',
].join('\n');

describe('clasificarFactura', () => {
  it('factura emitida por la empresa -> Facturas Cliente', () => {
    expect(clasificarFactura(CLIENTE, { rtnPropio: EMPRESA })?.tipo).toBe('FAC');
  });

  it('factura de proveedor con "Código de cliente" y "Vendido por" -> Facturas Proveedores (la empresa es el cliente)', () => {
    expect(clasificarFactura(PROVEEDOR, { rtnPropio: EMPRESA })?.tipo).toBe('FPR');
  });

  it('factura de proveedor sencilla -> Facturas Proveedores', () => {
    const r = clasificarFactura('Factura 000-003-01-00000915\nCliente: Distribuidora Ficticia', { rtnPropio: EMPRESA });
    expect(r?.tipo).toBe('FPR');
  });

  it('sin EMPRESA_RTN configurado: decide por las etiquetas', () => {
    expect(clasificarFactura(CLIENTE)?.tipo).toBe('FAC');
  });

  it('no es factura -> no sugiere nada', () => {
    expect(clasificarFactura('Orden de compra OC-2026-0215\nProveedor: Llantas Ficticias')).toBeUndefined();
  });
});