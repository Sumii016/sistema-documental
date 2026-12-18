// Funciones puras: no dependen de Nest, TypeORM ni la BD → fáciles de probar

/** tamaño máximo de un documento, venga de donde venga: 20 MB, igual que el CHECK de la BD */
export const MAX_BYTES = 20 * 1024 * 1024;

// Los primeros bytes de cada formato ("número mágico")
const FIRMAS = [
  {
    mime: 'application/pdf',
    ext: 'pdf',
    bytes: [0x25, 0x50, 0x44, 0x46, 0x2d],
  }, // %PDF-
  { mime: 'image/png', ext: 'png', bytes: [0x89, 0x50, 0x4e, 0x47] }, // .PNG
  { mime: 'image/jpeg', ext: 'jpg', bytes: [0xff, 0xd8, 0xff] },
];

export function detectarTipo(contenido: Buffer) {
  return FIRMAS.find((f) => f.bytes.every((b, i) => contenido[i] === b));
}

// En LIKE, % y _ son comodines; los "escapamos" para buscarlos como texto normal
export function escaparLike(texto: string): string {
  return texto.replace(/[\\%_]/g, '\\$&');
}


/**
 * Nombre del archivo tal como lo escribió la persona.
 * Multer lee el nombre como latin1, pero los navegadores lo mandan en UTF-8:
 * "Cotización.pdf" llegaba como "CotizaciÃ³n.pdf". Aquí se corrige.
 * Si el nombre no tiene tildes ni ñ, o ya venía bien, se deja igual.
 */
export function nombreArchivo(original: string): string {
  if (!/[\u0080-\u00ff]/.test(original)) return original; // sin tildes: nada que corregir
  const utf8 = Buffer.from(original, 'latin1').toString('utf8');
  return utf8.includes('\uFFFD') ? original : utf8; // si no era UTF-8, se deja como llegó
}
