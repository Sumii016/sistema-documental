// Copia de pdfjs-dist a public/pdfjs/ lo que necesita el visor de PDF:
// - wasm/           decodificadores de imágenes de ESCÁNER (JBIG2, JPEG 2000)
// - cmaps/          mapas de caracteres (textos en otros idiomas)
// - standard_fonts/ letras estándar (PDF que no traen sus fuentes)
// Todo lo que está en public/ Vite lo sirve tal cual: /pdfjs/wasm/jbig2.wasm
// Se ejecuta solo antes de "npm run dev" y "npm run build" (scripts predev y prebuild).
import { cpSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const origen = path.dirname(require.resolve('pdfjs-dist/package.json'));
const destino = path.join(import.meta.dirname, '..', 'public', 'pdfjs');

// Se borra y se copia de nuevo: así siempre coincide con la versión instalada de pdf.js
rmSync(destino, { recursive: true, force: true });
for (const carpeta of ['wasm', 'cmaps', 'standard_fonts']) {
  cpSync(path.join(origen, carpeta), path.join(destino, carpeta), { recursive: true });
}
console.log('pdf.js: decodificadores y fuentes copiados a public/pdfjs');
