import { Injectable, Logger } from '@nestjs/common';
import { readFileSync } from 'node:fs';

const TIEMPO_MAXIMO_MS = 60_000; // un adjunto grande (40 páginas) puede tardar
const MAX_BYTES = 20 * 1024 * 1024; // igual que una subida normal

/** Lo que responde SAP al preguntar por un No. SAP (docNum) */
// "crudo": lo que respondió SAP, tal cual (se guarda con el documento para verlo en su detalle)
export type RespuestaAdjuntos =
  | { tipo: 'lista'; archivos: string[]; crudo: Record<string, unknown> } // varios: hay que pedir cada uno
  | { tipo: 'archivo'; nombre: string; contenido: Buffer; crudo: Record<string, unknown> } // uno: viene directo
  | { tipo: 'no-existe' }; // {"error":"No se encontró una factura con los datos ingresados."}

/**
 * Habla con el servicio de SAP:
 *   GET {SAP_URL}/descargar-adjunto?docNum=X               -> lista de adjuntos (o el archivo, si es uno solo)
 *   GET {SAP_URL}/descargar-adjunto?docNum=X&archivo=Y     -> el archivo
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

  async adjuntos(docNum: number): Promise<RespuestaAdjuntos> {
    const r = await this.pedir(`/descargar-adjunto?docNum=${docNum}`);
    if (this.esJson(r)) {
      const cuerpo = (await r.json()) as Record<string, unknown> & { archivos?: unknown; error?: unknown };
      if (Array.isArray(cuerpo.archivos)) {
        return {
          tipo: 'lista',
          // hoy son nombres ("INV_2026_0157.pdf"); si algún día SAP manda objetos con
          // NombreArchivo y Extension (con DocEntry, Proveedor...), también se entienden
          archivos: cuerpo.archivos
            .map((a: unknown) => {
              if (typeof a === 'string') return a;
              const o = a as Record<string, unknown> | null;
              if (o && typeof o.NombreArchivo === 'string') {
                return typeof o.Extension === 'string' && o.Extension ? `${o.NombreArchivo}.${o.Extension}` : o.NombreArchivo;
              }
              return null;
            })
            .filter((a): a is string => a !== null),
          crudo: cuerpo,
        };
      }
      if (cuerpo.error || r.status === 404) return { tipo: 'no-existe' };
      throw new Error(`Respuesta inesperada de SAP (${r.status})`);
    }
    if (!r.ok) throw new Error(`SAP respondió ${r.status}`);
    // un solo adjunto: viene el archivo directo; su nombre, en el encabezado Content-Disposition
    const nombre = nombreDeEncabezado(r.headers.get('content-disposition')) ?? `SAP-${docNum}`;
    const contenido = await this.leer(r);
    // SAP no manda JSON cuando hay un solo adjunto: se guarda lo que sí dijo (nombre, tipo y tamaño)
    const crudo = {
      archivos: [nombre],
      tipoContenido: r.headers.get('content-type'),
      tamanoBytes: contenido.length,
    };
    return { tipo: 'archivo', nombre, contenido, crudo };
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