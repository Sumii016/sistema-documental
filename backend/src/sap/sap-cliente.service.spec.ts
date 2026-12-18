import { archivoDeFila, docNumDeFila, nombreDeEncabezado } from './sap-cliente.service';

describe('nombreDeEncabezado (nombre del adjunto que manda SAP)', () => {
  it('lee el nombre normal', () => {
    expect(nombreDeEncabezado('attachment; filename="FACT.407-1202-01 DUCA PY-7126.pdf"')).toBe(
      'FACT.407-1202-01 DUCA PY-7126.pdf',
    );
  });

  it('lee el nombre con tildes (filename*=UTF-8)', () => {
    expect(nombreDeEncabezado("attachment; filename*=UTF-8''Cotizaci%C3%B3n.pdf")).toBe('Cotización.pdf');
  });

  it('nunca devuelve una ruta: solo el nombre', () => {
    expect(nombreDeEncabezado('attachment; filename="../../windows/x.pdf"')).toBe('x.pdf');
  });

  it('sin encabezado: null', () => {
    expect(nombreDeEncabezado(null)).toBeNull();
  });
});

describe('filas de SAP (formato=json)', () => {
  const fila = {
    'Tipo documento': 'Factura de proveedor',
    DocEntry: 20683,
    NumeroFacturaSAP: 10001223,
    FacturaProveedor: 'INV/2026/0157',
    Proveedor: 'BENSERCA 18 S.A',
    NombreArchivo: 'Docs Benserca 18 CONSOLIDADO SPS',
    Extension: 'pdf',
  };

  it('arma el nombre del archivo con su extensión', () => {
    expect(archivoDeFila(fila)).toBe('Docs Benserca 18 CONSOLIDADO SPS.pdf');
  });

  it('no repite la extensión si ya viene en el nombre', () => {
    expect(archivoDeFila({ ...fila, NombreArchivo: 'F-3239.pdf' })).toBe('F-3239.pdf');
  });

  it('nunca devuelve una ruta', () => {
    expect(archivoDeFila({ ...fila, NombreArchivo: '..\\..\\x' })).toBe('x.pdf');
  });

  it('sin nombre: null', () => {
    expect(archivoDeFila({ ...fila, NombreArchivo: '' })).toBeNull();
  });

  it('lee el No. SAP', () => {
    expect(docNumDeFila(fila)).toBe(10001223);
    expect(docNumDeFila({ NumeroFacturaSAP: 'abc' })).toBeNull();
  });
});