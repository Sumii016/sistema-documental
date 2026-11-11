// Lectura de PDF con pdfjs-dist:
// - extraerTextoPdf(): el texto que el PDF ya trae (PDF generado por SAP, Odoo, etc.)
// - renderizarPaginas(): "fotografía" de cada página, para pasarla al OCR (PDF escaneado)

import { dirname, join } from 'node:path';

const MAX_PAGINAS = 5;

// Carpeta de pdfjs-dist. De ahí salen:
// - wasm/: decodificadores de las imágenes que usan los ESCÁNERES (JPEG 2000, JBIG2).
//   Sin ellos, un PDF escaneado se "dibuja" en blanco y el OCR no lee nada.
// - standard_fonts/: letras estándar, para dibujar bien los PDF que no traen sus fuentes.
const CARPETA_PDFJS = dirname(require.resolve('pdfjs-dist/package.json'));
// pdfjs exige que terminen en "/" (en Windows las rutas usan "\": se cambian por "/")
const carpeta = (nombre: string) => `${join(CARPETA_PDFJS, nombre).replace(/\\/g, '/')}/`;
const RECURSOS = {
  wasmUrl: carpeta('wasm'),
  standardFontDataUrl: carpeta('standard_fonts'),
};
const TIEMPO_MAXIMO_MS = 15_000;

interface ItemTexto {
  str: string;
  transform: number[]; // [a, b, c, d, x, y]
  width: number;
}

// Lo mínimo que usamos de la fábrica de lienzos que trae pdfjs (usa @napi-rs/canvas en Node)
interface FabricaLienzos {
  create(ancho: number, alto: number): {
    canvas: { toBuffer(tipo: 'image/png'): Buffer };
    context: unknown;
  };
}

async function abrir(contenido: Buffer) {
  // pdfjs-dist es un módulo ESM: se carga con import() dinámico
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const tarea = pdfjs.getDocument({
    data: new Uint8Array(contenido), // copia: pdfjs no toca el archivo original
    disableFontFace: true,
    useSystemFonts: false,
    verbosity: 0, // sin mensajes en consola
    ...RECURSOS,
  });
  // Si tarda demasiado (PDF dañado o malicioso), se cancela y la promesa falla
  const temporizador = setTimeout(() => void tarea.destroy(), TIEMPO_MAXIMO_MS);
  const cerrar = async () => {
    clearTimeout(temporizador);
    await tarea.destroy();
  };
  return { tarea, cerrar };
}

export async function extraerTextoPdf(contenido: Buffer): Promise<string> {
  const { tarea, cerrar } = await abrir(contenido);
  try {
    const pdf = await tarea.promise;
    const lineas: string[] = [];
    const paginas = Math.min(pdf.numPages, MAX_PAGINAS);

    for (let n = 1; n <= paginas; n++) {
      const pagina = await pdf.getPage(n);
      const { items } = await pagina.getTextContent();

      // Agrupar los pedazos de texto por renglón (misma altura "y")
      const renglones = new Map<number, ItemTexto[]>();
      for (const it of items as ItemTexto[]) {
        if (!it.str?.trim()) continue;
        const y = Math.round(it.transform[5] / 3) * 3;
        const r = renglones.get(y) ?? [];
        r.push(it);
        renglones.set(y, r);
      }

      // De arriba hacia abajo; dentro del renglón, de izquierda a derecha.
      // Un hueco grande entre dos pedazos = otra columna -> se separan con 2 espacios.
      for (const y of [...renglones.keys()].sort((a, b) => b - a)) {
        const partes = renglones.get(y)!.sort((a, b) => a.transform[4] - b.transform[4]);
        let linea = '';
        let finAnterior = 0;
        for (const p of partes) {
          const x = p.transform[4];
          if (linea) linea += x - finAnterior > 10 ? '  ' : ' ';
          linea += p.str.trim();
          finAnterior = x + p.width;
        }
        lineas.push(linea);
      }
      pagina.cleanup();
    }
    return lineas.join('\n');
  } finally {
    await cerrar();
  }
}

/** Convierte cada página en una imagen PNG (para el OCR). Máximo `maxPaginas`. */
export async function renderizarPaginas(contenido: Buffer, maxPaginas = 3): Promise<Buffer[]> {
  const { tarea, cerrar } = await abrir(contenido);
  try {
    const pdf = await tarea.promise;
    const fabrica = pdf.canvasFactory as FabricaLienzos;
    const imagenes: Buffer[] = [];

    for (let n = 1; n <= Math.min(pdf.numPages, maxPaginas); n++) {
      const pagina = await pdf.getPage(n);
      // Escala 2 (~150 ppp) se lee bien; páginas enormes se reducen para no gastar memoria
      const base = pagina.getViewport({ scale: 1 });
      const escala = Math.min(2, 3000 / Math.max(base.width, base.height));
      const viewport = pagina.getViewport({ scale: escala });

      const { canvas, context } = fabrica.create(Math.ceil(viewport.width), Math.ceil(viewport.height));
      await pagina.render({ canvas, canvasContext: context, viewport } as unknown as Parameters<
        typeof pagina.render
      >[0]).promise;
      imagenes.push(canvas.toBuffer('image/png'));
      pagina.cleanup();
    }
    return imagenes;
  } finally {
    await cerrar();
  }
}