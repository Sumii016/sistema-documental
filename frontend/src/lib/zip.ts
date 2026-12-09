import { unzip, type UnzipFileInfo } from 'fflate';
import { MAX_MB, tipoPorNombre } from '@/lib/documentos';

/** Un ZIP de más de esto no se abre (se abre en el navegador: cuida la memoria de la PC) */
export const MAX_ZIP_MB = 200;

/**
 * Abre un .zip EN EL NAVEGADOR y devuelve sus documentos como archivos normales.
 * El servidor nunca recibe el ZIP: recibe cada documento y lo revisa igual que siempre
 * (así un ZIP malicioso no puede afectar al servidor).
 * Se saltan carpetas, archivos ocultos, formatos no permitidos y los que pasan de 20 MB.
 */
export async function abrirZip(zip: File, maximo: number): Promise<{ archivos: File[]; omitidos: string[] }> {
  if (zip.size > MAX_ZIP_MB * 1024 * 1024) {
    return { archivos: [], omitidos: [`${zip.name} (el ZIP pasa de ${MAX_ZIP_MB} MB)`] };
  }
  const datos = new Uint8Array(await zip.arrayBuffer());
  const omitidos: string[] = [];
  let aceptados = 0;

  const filtro = (f: UnzipFileInfo) => {
    const nombre = f.name.split('/').pop() ?? '';
    // carpetas, ocultos (.DS_Store) y la basura que agrega macOS
    if (!nombre || nombre.startsWith('.') || f.name.startsWith('__MACOSX/')) return false;
    if (!tipoPorNombre(nombre)) {
      omitidos.push(`${nombre} (formato no permitido)`);
      return false;
    }
    if (f.originalSize > MAX_MB * 1024 * 1024) {
      omitidos.push(`${nombre} (pesa más de ${MAX_MB} MB)`);
      return false;
    }
    if (aceptados >= maximo) {
      omitidos.push(`${nombre} (pasa del máximo de ${maximo})`);
      return false;
    }
    aceptados++;
    return true;
  };

  const contenido = await new Promise<Record<string, Uint8Array>>((listo, fallo) =>
    unzip(datos, { filter: filtro }, (e, r) => (e ? fallo(e) : listo(r))),
  );
  const archivos = Object.entries(contenido).map(([ruta, bytes]) => {
    const nombre = nombreLegible(ruta.split('/').pop()!);
    return new File([new Uint8Array(bytes)], nombre, { type: tipoPorNombre(nombre), lastModified: zip.lastModified });
  });
  return { archivos, omitidos };
}

/**
 * Muchos programas guardan los nombres en UTF-8 SIN marcarlo en el ZIP; entonces se leen como latin1
 * y "Cotización" sale "CotizaciÃ³n". Si al volver a leerlos como UTF-8 quedan bien, se usa eso.
 */
function nombreLegible(nombre: string): string {
  if (!/[\u0080-\u00ff]/.test(nombre)) return nombre; // sin tildes ni ñ
  if (/[^\u0000-\u00ff]/.test(nombre)) return nombre; // ya trae letras fuera de latin1: se leyó bien
  const bytes = Uint8Array.from(nombre, (c) => c.charCodeAt(0) & 0xff);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return nombre; // no era UTF-8: se deja como venía
  }
}