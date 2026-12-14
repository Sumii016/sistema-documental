import { nombreDeEncabezado } from './sap-cliente.service';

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