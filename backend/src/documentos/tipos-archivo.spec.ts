import { MIME_XLS, MIME_XLSX, detectarTipoDocumento, disposicion } from './tipos-archivo';

const zip = (...nombres: string[]) =>
  Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from(nombres.join('\0'), 'latin1')]);
const ole = (...flujos: string[]) =>
  Buffer.concat([
    Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
    ...flujos.map((f) => Buffer.from(f, 'utf16le')),
  ]);

describe('detectarTipoDocumento', () => {
  it('reconoce PDF por su firma', () => {
    expect(detectarTipoDocumento(Buffer.from('%PDF-1.4\n%%EOF'))?.mime).toBe('application/pdf');
  });

  it('reconoce un .xlsx y un .xls', () => {
    expect(detectarTipoDocumento(zip('[Content_Types].xml', 'xl/workbook.xml'))?.mime).toBe(MIME_XLSX);
    expect(detectarTipoDocumento(ole('Workbook'))?.mime).toBe(MIME_XLS);
  });

  it('rechaza Excel con macros', () => {
    expect(detectarTipoDocumento(zip('[Content_Types].xml', 'xl/workbook.xml', 'xl/vbaProject.bin'))).toBeNull();
    expect(detectarTipoDocumento(ole('Workbook', '_VBA_PROJECT'))).toBeNull();
  });

  it('rechaza un ZIP cualquiera, un Word viejo y un texto', () => {
    expect(detectarTipoDocumento(zip('foto.jpg'))).toBeNull();
    expect(detectarTipoDocumento(ole('WordDocument'))).toBeNull();
    expect(detectarTipoDocumento(Buffer.from('hola'))).toBeNull();
  });
});

describe('disposicion', () => {
  it('no deja pasar comillas ni saltos de línea a la cabecera', () => {
    const h = disposicion('attachment', 'mal"\r\nX-Hack: 1.pdf');
    expect(h).not.toMatch(/[\r\n]/);
    expect(h.startsWith('attachment; filename="mal___X-Hack: 1.pdf"')).toBe(true);
  });

  it('conserva tildes en la versión codificada', () => {
    expect(disposicion('inline', 'Facturación.pdf')).toContain("filename*=UTF-8''Facturaci%C3%B3n.pdf");
  });
});