import { detectarTipo } from '../facturas-por-cobrar/archivos';

export const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const MIME_XLS = 'application/vnd.ms-excel';

// los "formatos" que ve la persona en el filtro, y los tipos reales de cada uno
export const FORMATOS = {
  pdf: ['application/pdf'],
  imagen: ['image/png', 'image/jpeg'],
  excel: [MIME_XLSX, MIME_XLS],
} as const;
export type Formato = keyof typeof FORMATOS;
export const NOMBRES_FORMATO = Object.keys(FORMATOS) as Formato[];

const FIRMA_ZIP = 0x04034b50; // "PK\x03\x04": un .xlsx por dentro es un ZIP
const FIRMA_OLE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]); // .xls (Office 97-2003)

/**
 * detecta el tipo REAL por los bytes del archivo, nunca por la extension
 * PDF, PNG y JPEG los reconoce detectarTipo(); aqui se agrega Excel
 * los Excel con macros se rechazan: pueden traer codigo.
 */
export function detectarTipoDocumento(b: Buffer): { mime: string; ext: string } | null {
  const base = detectarTipo(b);
  if (base) return { mime: base.mime, ext: base.ext };

  // .xlsx: un ZIP que adentro tiene la estructura de un libro de excel
  if (b.length >= 4 && b.readUInt32LE(0) === FIRMA_ZIP) {
    const texto = b.toString('latin1'); // los nombres de archivo del ZIP van sin comprimir
    if (!texto.includes('[Content_Types].xml') || !texto.includes('xl/workbook.xml')) return null;
    if (texto.includes('vbaProject.bin')) return null; // con macros
    return { mime: MIME_XLSX, ext: 'xlsx' };
  }

  // .xls: formato OLE con un "Workbook" (un .doc de Word tambien es OLE, pero no tiene Workbook)
  if (b.length >= 8 && b.subarray(0, 8).equals(FIRMA_OLE)) {
    if (!b.includes(Buffer.from('Workbook', 'utf16le'))) return null;
    if (b.includes(Buffer.from('_VBA_PROJECT', 'utf16le'))) return null; // con macros
    return { mime: MIME_XLS, ext: 'xls' };
  }
  return null;
}

/**
 * cabecera Content-Disposition segura para un nombre escrito por una persona
 * un nombre con comillas o saltos de linea podria "romper" la cabecera http,
 * por eso va una version solo-ASCII y otra codificada (filename*), que entienden los navegadores.
 */
export function disposicion(modo: 'inline' | 'attachment', nombre: string): string {
  const ascii = nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // quita tildes: "Facturación" -> "Facturacion"
    .replace(/[^\x20-\x7e]/g, '_') // cualquier otro caracter raro -> _
    .replace(/["\\]/g, '_');
  return `${modo}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nombre)}`;
}