import type { EstadoAprobacion, EstadoLectura, EstadoSolicitud } from "@/tipos";

// "Datos históricos" empieza en 2021: los filtros de fecha no van antes (ni despues de hoy)
export const FECHA_INICIO = '2021-01-01';
export const hoy = () => new Date().toLocaleDateString('en-CA'); // 'AAAA-MM-DD' en hora local

export const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const MIME_XLS = 'application/vnd.ms-excel';
export const VISIBLES = ['application/pdf', 'image/png', 'image/jpeg']; // se pueden mostrar en el visor
export const ACEPTADOS = [...VISIBLES, MIME_XLSX, MIME_XLS];
export const EXTENSIONES_ACEPTADAS = '.pdf,.png,.jpg,.jpeg,.xlsx,.xls';
export const MAX_MB = 20;

/** Archivos por petición en la carga masiva (el backend acepta hasta 10) */
const POR_LOTE = 10;

/** Los primeros de la cola que caben en una petición: hasta 10 y MAX_MB en total (Caddy corta en 25 MB) */
export function tomarLote<T extends { archivo: { size: number } }>(cola: T[]): T[] {
    let bytes = 0;
    const corte = cola.findIndex((f, i) => i === POR_LOTE || ((bytes += f.archivo.size) > MAX_MB * 1024 * 1024 && i > 0));
    return corte === -1 ? cola : cola.slice(0, corte);
}

export const esExcel = (mime: string) => mime === MIME_XLSX || mime === MIME_XLS;

/** Algunos windows no informan el tipo de un .xls: se mira tambien la extension */
export function tipoDeArchivo(f: File): string {
    if (f.type) return f.type;
    const ext = f.name.toLowerCase().split('.').pop();
    return ext == 'xls' ? MIME_XLS : ext === 'xlsx' ? MIME_XLSX : '';
}

export function tamano(bytes: number): string {
    return bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export const ESTADO_LECTURA: Record<EstadoLectura, { texto: string; clase: string }> = {
    PENDIENTE: { texto: 'Leyendo…', clase: 'bg-amber-100 text-amber-800' },
    PROCESANDO: { texto: 'Leyendo…', clase: 'bg-amber-100 text-amber-800' },
    LEIDO: { texto: 'Leído', clase: 'bg-emerald-100 text-emerald-800' },
    ERROR: { texto: 'No se pudo leer', clase: 'bg-red-100 text-red-800' },
    NO_APLICA: { texto: 'Manual', clase: 'bg-muted text-muted-foreground' },
};

// aprobación del jefe: APROBADO no muestra etiqueta (es lo normal)
export const ESTADO_APROBACION: Record<EstadoAprobacion, { texto: string; clase: string } | null> = {
    PENDIENTE: { texto: 'Por aprobar', clase: 'bg-amber-100 text-amber-900' },
    APROBADO: null,
    RECHAZADO: { texto: 'Rechazado', clase: 'bg-red-100 text-red-800' },
};

export const ESTADO_SOLICITUD: Record<EstadoSolicitud, { texto: string; clase: string }> = {
    PENDIENTE: { texto: 'Esperando al jefe', clase: 'bg-amber-100 text-amber-900' },
    APROBADA: { texto: 'Aprobada: puedes editar', clase: 'bg-emerald-100 text-emerald-800' },
    RECHAZADA: { texto: 'Rechazada', clase: 'bg-red-100 text-red-800' },
    USADA: { texto: 'Usada', clase: 'bg-muted text-muted-foreground' },
};

/** Avisa a la app (menú, bandeja) que algo cambió en las aprobaciones */
export const EVENTO_APROBACIONES = 'sgd:aprobaciones';
export const avisarAprobaciones = () => window.dispatchEvent(new Event(EVENTO_APROBACIONES));
// ---- Subir varios: también se aceptan .zip (se abren en el navegador) ----
export const EXTENSIONES_CON_ZIP = `${EXTENSIONES_ACEPTADAS},.zip`;
export const esZip = (f: File) =>
    /\.zip$/i.test(f.name) || f.type === 'application/zip' || f.type === 'application/x-zip-compressed';

/** Tipo por la extensión (los archivos que salen de un ZIP no traen tipo) */
export function tipoPorNombre(nombre: string): string {
    const ext = nombre.toLowerCase().split('.').pop();
    const tipos: Record<string, string> = {
        pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', xlsx: MIME_XLSX, xls: MIME_XLS,
    };
    return (ext && tipos[ext]) || '';
}