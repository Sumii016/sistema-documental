import { interpretarFacturaCliente } from './lector-factura-cliente';

// Texto FICTICIO con el mismo acomodo que la factura de cliente (2+ espacios = otra columna)
const FACTURA = [
  'Distribuidora Ficticia S.A.',
  'RTN 08011999000101                                   RTN 08011999000101',
  'CAI: 111111-22222A-3333B4-44CC55-6666D7-8E          Fecha limite de emisión: 31/12/2026',
  'Rango autorizado: Desde: 000-001-01-00000001        Hasta: 000-001-01-00099999',
  '                                        Lugar de emisión      Dia      Mes      Año',
  'Factura No: 000-001-01-00012345          CENTRAL1      05       11       2026',
  ' Código de cliente          Nombre                                  RTN',
  ' 0000000000001              TALLER FICTICIO EL PROGRESO             08011999000202',
  ' Vendido por                Tipo de venta                           Orden de compra',
  ' JUAN PEREZ FICTICIO        CONTADO                                 OC-2026-0215',
  ' Subtotal  L 1,000.00',
].join('\n');

describe('interpretarFacturaCliente', () => {
  it('lee número, cliente, RTN del cliente y la fecha en 3 columnas', () => {
    const r = interpretarFacturaCliente(FACTURA, { rtnPropio: '08011999000101' });
    expect(r.campos).toEqual({
      numeroDocumento: '000-001-01-00012345',
      fechaDocumento: '2026-11-05',
      codigoCliente: '0000000000001',
      rtn: '08011999000202',
      nombre: 'TALLER FICTICIO EL PROGRESO',
      vendedor: 'JUAN PEREZ FICTICIO',
      tipoVenta: 'CONTADO',
      ordenCompra: 'OC-2026-0215',
    });
    expect(r.advertencias).toEqual([]);
  });

  it('no confunde el número con el "Rango autorizado" ni la fecha con la "Fecha límite"', () => {
    const r = interpretarFacturaCliente(FACTURA);
    expect(r.campos.numeroDocumento).not.toBe('000-001-01-00000001');
    expect(r.campos.fechaDocumento).not.toBe('2026-12-31');
  });

  it('cliente sin RTN (consumidor final): solo el nombre, con aviso', () => {
    const r = interpretarFacturaCliente(
      FACTURA.replace('TALLER FICTICIO EL PROGRESO             08011999000202', 'CONSUMIDOR FINAL'),
    );
    expect(r.campos.nombre).toBe('CONSUMIDOR FINAL');
    expect(r.campos.rtn).toBeUndefined();
    expect(r.advertencias).toHaveLength(1);
  });

  it('nunca devuelve el RTN de la empresa como RTN del cliente', () => {
    const r = interpretarFacturaCliente(FACTURA.replace('08011999000202', '08011999000101'), {
      rtnPropio: '08011999000101',
    });
    expect(r.campos.rtn).toBeUndefined();
  });

  it('sin orden de compra: vendedor y tipo de venta igual se leen', () => {
    const r = interpretarFacturaCliente(FACTURA.replace('                                 OC-2026-0215', ''));
    expect(r.campos.vendedor).toBe('JUAN PEREZ FICTICIO');
    expect(r.campos.tipoVenta).toBe('CONTADO');
    expect(r.campos.ordenCompra).toBeUndefined();
  });

  it('salta un sello suelto ("ORIGINAL") entre el encabezado y los datos de venta', () => {
    const r = interpretarFacturaCliente(
      FACTURA.replace(' JUAN PEREZ FICTICIO', ' ORIGINAL\n JUAN PEREZ FICTICIO'),
    );
    expect(r.campos.vendedor).toBe('JUAN PEREZ FICTICIO');
    expect(r.campos.tipoVenta).toBe('CONTADO');
  });

  it('fecha que no existe: no la inventa', () => {
    const r = interpretarFacturaCliente(FACTURA.replace('05       11', '31       02'));
    expect(r.campos.fechaDocumento).toBeUndefined();
  });

  it('texto que no es factura de cliente: no inventa datos', () => {
    const r = interpretarFacturaCliente('Orden de compra OC-2026-0215');
    expect(r.campos).toEqual({});
  });
});