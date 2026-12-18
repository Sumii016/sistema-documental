import { Injectable, Logger } from '@nestjs/common';
import { readFileSync } from 'node:fs';

const TIEMPO_MAXIMO_MS = 60_000; // un adjunto grande (40 páginas) puede tardar
const MAX_BYTES = 20 * 1024 * 1024; // igual que una subida normal

/** Cómo se busca en SAP: por el No. SAP (docNum) o por el número de factura del proveedor (numAtCard) */
export type CriterioSap = { docNum: number; numAtCard?: undefined } | { numAtCard: string; docNum?: undefined };

/**
 * Una fila de SAP = un adjunto, con los datos de su factura, tal cual los manda SAP:
 * { "Tipo documento", DocEntry, NumeroFacturaSAP, FacturaProveedor, Proveedor, NombreArchivo, Extension, RutaDestino }
 */
export type FilaSap = Record<string, unknown>;

/**
 * Habla con el servicio de SAP:
 *   GET {SAP_URL}/descargar-adjunto?formato=json&docNum=X      -> datos de la factura y de cada adjunto
 *   GET {SAP_URL}/descargar-adjunto?formato=json&numAtCard=Y   -> lo mismo, por el No. de factura del proveedor
 *   GET {SAP_URL}/descargar-adjunto?docNum=X&archivo=Z         -> el archivo
 * La dirección viene de la configuración del servidor (SAP_URL), nunca del código.
 * Si SAP algún día pide token: SAP_TOKEN_FILE = archivo en C:\SGD\secretos con el token (se manda como Bearer).
 */
@Injectable()
export class SapClienteService {
  private readonly log = new Logger(SapClienteService.name);

  /** null = falta SAP_URL o no es https: la conexión queda apagada */
  base(): string | null {
    const url = process.env.SAP_URL?.trim().replace(/\/+$/, '');
    if (!url) return null;
    if (!url.startsWith('https://')) {
      this.log.error('SAP_URL debe empezar con https:// (conexión cifrada). La conexión con SAP queda apagada.');
      return null;
    }
    return url;
  }

  /**
   * Los datos de la factura y de cada adjunto. Responde { ok, cantidad, rows: [...] }, una fila por adjunto.
   * Sin filas (o { error }) = SAP no tiene esa factura.
   */
  async buscar(criterio: CriterioSap): Promise<FilaSap[]> {
    const filtro =
      criterio.docNum !== undefined
        ? `docNum=${criterio.docNum}`
        : `numAtCard=${encodeURIComponent(criterio.numAtCard)}`;
    const r = await this.pedir(`/descargar-adjunto?formato=json&${filtro}`);
    if (!this.esJson(r)) throw new Error(`SAP no respondió en formato JSON (${r.status})`);
    const cuerpo = (await r.json()) as { ok?: unknown; rows?: unknown; error?: unknown };
    if (Array.isArray(cuerpo.rows)) {
      return (cuerpo.rows as unknown[]).filter(
        (f): f is FilaSap => typeof f === 'object' && f !== null && !Array.isArray(f),
      );
    }
    if (cuerpo.error || cuerpo.ok === false || r.status === 404) return [];
    throw new Error(`Respuesta inesperada de SAP (${r.status})`);
  }

  async descargar(docNum: number, archivo: string): Promise<Buffer> {
    const r = await this.pedir(`/descargar-adjunto?docNum=${docNum}&archivo=${encodeURIComponent(archivo)}`);
    if (this.esJson(r) || !r.ok) throw new Error(`SAP no entregó el archivo (${r.status})`);
    return this.leer(r);
  }

  private async pedir(ruta: string): Promise<Response> {
    const base = this.base();
    if (!base) throw new Error('La conexión con SAP no está configurada (SAP_URL)');
    const token = leerToken();
    return fetch(base + ruta, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal: AbortSignal.timeout(TIEMPO_MAXIMO_MS),
      redirect: 'error', // no seguir redirecciones a otros sitios
    });
  }

  private esJson(r: Response): boolean {
    return (r.headers.get('content-type') ?? '').includes('application/json');
  }

  /** el archivo completo, sin pasar de 20 MB (se corta antes si SAP avisa que es más grande) */
  private async leer(r: Response): Promise<Buffer> {
    const anunciado = Number(r.headers.get('content-length') ?? 0);
    if (anunciado > MAX_BYTES) throw new Error('El adjunto pasa de 20 MB');
    const contenido = Buffer.from(await r.arrayBuffer());
    if (contenido.length > MAX_BYTES) throw new Error('El adjunto pasa de 20 MB');
    return contenido;
  }
}

/** el token (si SAP lo pide) se lee de un archivo de secretos: nunca va en el código ni en el .env */
function leerToken(): string | null {
  const archivo = process.env.SAP_TOKEN_FILE?.trim();
  if (!archivo) return null;
  try {
    return readFileSync(archivo, 'utf8').trim() || null;
  } catch {
    return null;
  }
}

/** No. SAP de la fila (NumeroFacturaSAP); null si no viene o no es un número válido */
export function docNumDeFila(fila: FilaSap): number | null {
  const n = Number(fila.NumeroFacturaSAP);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** Nombre del archivo como lo pide SAP: NombreArchivo + "." + Extension. Nunca una ruta. */
export function archivoDeFila(fila: FilaSap): string | null {
  const nombre = typeof fila.NombreArchivo === 'string' ? fila.NombreArchivo.trim() : '';
  if (!nombre) return null;
  const ext = typeof fila.Extension === 'string' ? fila.Extension.trim().replace(/^\./, '') : '';
  const completo = ext && !nombre.toLowerCase().endsWith(`.${ext.toLowerCase()}`) ? `${nombre}.${ext}` : nombre;
  return completo.split(/[\\/]/).pop() || null;
}

/** attachment; filename="x.pdf"  o  filename*=UTF-8''Cotizaci%C3%B3n.pdf */
export function nombreDeEncabezado(encabezado: string | null): string | null {
  if (!encabezado) return null;
  const utf8 = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(encabezado)?.[1];
  if (utf8) {
    try {
      return decodeURIComponent(utf8.trim());
    } catch {
      /* sigue con el otro formato */
    }
  }
  const simple = /filename\s*=\s*"?([^";]+)"?/i.exec(encabezado)?.[1];
  // solo el nombre: nunca una ruta ("../../x")
  return simple ? simple.trim().split(/[\\/]/).pop() || null : null;
}