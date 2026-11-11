import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Document, Page, pdfjs } from 'react-pdf';
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

// el "trabajador" de PDF.js corre aparte para no congelar la pagina
pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();

// Donde estan los decodificadores y fuentes de pdf.js (los copia vite-plugin-static-copy)
// - wasm: imagenes de los ESCANERES (JBIG2 = texto en blanco y negro, JPEG 2000)
//   sin esto, un escaneo se ve casi en blanco
// va FUERA del componente: si cambiara en cada render, el PDF se volveria a cargar
const OPCIONES_PDF = {
  wasmUrl: '/pdfjs/wasm/',
  cMapUrl: '/pdfjs/cmaps/',
  standardFontDataUrl: '/pdfjs/standard_fonts/',
};

export default function VisorPdf({ datos }: { datos: ArrayBuffer }) {
  const [paginas, setPaginas] = useState(0);
  const [pagina, setPagina] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [ancho, setAncho] = useState(600);
  const contenedor = useRef<HTMLDivElement>(null);

  // PDF.js "consume" los bytes, asi que le damos una copia
  const archivo = useMemo(() => ({ data: new Uint8Array(datos.slice(0)) }), [datos]);

  // la pagina se ajusta al ancho disponible
  useEffect(() => {
    const el = contenedor.current;
    if (!el) return;
    const observador = new ResizeObserver(([e]) => setAncho(e.contentRect.width));
    observador.observe(el);
    return () => observador.disconnect();
  }, []);

  return (
    <div className="flex flex-col gap-3">
      {/* ---- Barra: páginas y zoom (sin descargar ni imprimir) ---- */}
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" aria-label="Página anterior"
            disabled={pagina <= 1} onClick={() => setPagina((p) => p - 1)}>
            <ChevronLeft aria-hidden="true" />
          </Button>
          <span className="min-w-28 text-center text-sm tabular-nums text-muted-foreground">
            {paginas ? `Página ${pagina} de ${paginas}` : 'Cargando…'}
          </span>
          <Button variant="outline" size="icon" aria-label="Página siguiente"
            disabled={pagina >= paginas} onClick={() => setPagina((p) => p + 1)}>
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" aria-label="Alejar"
            disabled={zoom <= 0.5} onClick={() => setZoom((z) => Math.round((z - 0.25) * 100) / 100)}>
            <ZoomOut aria-hidden="true" />
          </Button>
          <span className="w-14 text-center text-sm tabular-nums text-muted-foreground">{Math.round(zoom * 100)} %</span>
          <Button variant="outline" size="icon" aria-label="Acercar"
            disabled={zoom >= 2} onClick={() => setZoom((z) => Math.round((z + 0.25) * 100) / 100)}>
            <ZoomIn aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* ---- El documento ---- */}
      <div
        ref={contenedor}
        className="max-h-[75vh] select-none overflow-auto rounded-lg border bg-muted/50 print:hidden"
        onContextMenu={(e) => e.preventDefault()}
      >
        <Suspense fallback={<Skeleton className="aspect-[8.5/11] w-full" />}>
          <Document
            file={archivo}
            options={OPCIONES_PDF}
            onLoadSuccess={({ numPages }) => {
              setPaginas(numPages);
              setPagina(1);
            }}
            loading={<Skeleton className="aspect-[8.5/11] w-full" />}
            error={<p className="p-8 text-center text-muted-foreground">No se pudo mostrar el documento.</p>}
          >
            <Page
              pageNumber={pagina}
              width={Math.max(ancho - 2, 200) * zoom}
              renderTextLayer={false}
              renderAnnotationLayer={false}
            />
          </Document>
        </Suspense>
      </div>

      {/* si alguien presiona Ctrl+P, en lugar del documento sale esto */}
      <p className="hidden print:block">
        La impresión de documentos está deshabilitada. Si tienes permiso, usa "Descargar".
      </p>
    </div>
  );
}