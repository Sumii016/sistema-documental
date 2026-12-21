import { interpretarDocumento, normalizarFecha } from './lector-documentos';

describe('interpretarDocumento', () => {
  it('factura de SAP/Odoo (PDF con texto)', () => {
    const texto = [
      'Factura No. 000-004-01-00010007',
      'CAI: A1B2C3-D4E5F6-A7B8C9-D0E1F2-A3B4C5-07',
      'Emision: 2026-11-02  Vence: 2026-12-02',
      'Cliente: Taller Oriente Ficticio  RTN: 08011999000007',
      'TOTAL  L 2,277.00',
    ].join('\n');
    expect(interpretarDocumento(texto).campos).toEqual({
      numeroDocumento: '000-004-01-00010007',
      rtn: '08011999000007',
      nombre: 'Taller Oriente Ficticio',
      fechaDocumento: '2026-11-02',
    });
  });

  it('factura escaneada (OCR): un solo espacio y símbolos de más', () => {
    const texto = [
      'Factura No. 000-005-01-00010009',
      'Emision: 2026-11-01 Vence: 2026-11-16',
      'Cliente: Taller Escaneado Ficticio +RTN: 08011999000009',
    ].join('\n');
    const { campos } = interpretarDocumento(texto);
    expect(campos.nombre).toBe('Taller Escaneado Ficticio');
    expect(campos.rtn).toBe('08011999000009');
  });

  it('orden de compra con número propio y proveedor', () => {
    const texto = [
      'ORDEN DE COMPRA No. OC-2026-0153',
      'Fecha: 05/11/2026',
      'Proveedor: Repuestos del Norte (prueba)   R.T.N. 0801-1999-000123',
    ].join('\n');
    expect(interpretarDocumento(texto).campos).toEqual({
      numeroDocumento: 'OC-2026-0153',
      rtn: '08011999000123',
      nombre: 'Repuestos del Norte (prueba)',
      fechaDocumento: '2026-11-05',
    });
  });

  it('recibo y cheque', () => {
    expect(interpretarDocumento('Recibo #4521').campos.numeroDocumento).toBe('4521');
    expect(interpretarDocumento('Cheque N° 001234\nPáguese a: Luis Andino').campos).toMatchObject({
      numeroDocumento: '001234',
      nombre: 'Luis Andino',
    });
  });

  it('lee el número tras dos etiquetas seguidas ("No. documento:")', () => {
    const texto = 'ORDEN DE COMPRA\nEmpresa Ficticia de Pruebas S.A.\nNo. documento:   OC-2026-202\nFecha:   23/08/2026';
    expect(interpretarDocumento(texto).campos.numeroDocumento).toBe('OC-2026-202');
  });

  it.each([
    ['Número de documento: DOC-88', 'DOC-88'],
    ['No. de documento 4471', '4471'],
    ['Folio: 000123', '000123'],
    ['Correlativo No. 5521', '5521'],
    ['Ref. AB-2026-7', 'AB-2026-7'],
    ['Expediente: EXP-45/2026', 'EXP-45/2026'],
    ['Póliza N° 778899', '778899'],
    ['Código de documento: CD-12', 'CD-12'],
    ['Num. 9087', '9087'],
  ])('lee el número tras la etiqueta común "%s"', (texto, esperado) => {
    expect(interpretarDocumento(texto).campos.numeroDocumento).toBe(esperado);
  });

  it('no toma etiquetas dentro de otra palabra ("portafolio", "preferencia")', () => {
    expect(interpretarDocumento('Portafolio 2026 de clientes\nPreferencia 3 meses').campos.numeroDocumento).toBeUndefined();
  });

  it('salta las etiquetas que no traen número ("DOCUMENTO FICTICIO")', () => {
    const texto = 'DOCUMENTO FICTICIO\nORDEN DE COMPRA No. OC-2026-0153\nRECIBO DE PAGO #4521';
    expect(interpretarDocumento(texto).campos.numeroDocumento).toBe('OC-2026-0153');
    expect(interpretarDocumento('RECIBO DE PAGO #4521\nRecibimos de: Taller La Prueba').campos).toMatchObject({
      numeroDocumento: '4521',
      nombre: 'Taller La Prueba',
    });
  });

  it('no toma una palabra como número', () => {
    expect(interpretarDocumento('Factura Comercial').campos.numeroDocumento).toBeUndefined();
  });

  it('con texto vacío no inventa datos', () => {
    const r = interpretarDocumento('');
    expect(r.campos).toEqual({});
    expect(r.advertencias).toHaveLength(1);
  });
});

describe('normalizarFecha', () => {
  it('convierte y descarta fechas que no existen', () => {
    expect(normalizarFecha('2/11/2026')).toBe('2026-11-02');
    expect(normalizarFecha('31/02/2026')).toBeUndefined();
  });
});