import type { EstadoLectura } from "@/tipos";

// el sistema empezo en el 2026: los filtros de fecha no van antes (ni despues de hoy)
export const FECHA_INICIO = '2026-01-01';
export const hoy = () => new Date().toLocaleDateString('en-CA'); // 'AAAA-MM-DD' en hora local

export const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const MIME_XLS = 'application/vnd.ms-excel';
export const VISIBLES = ['application/pdf', 'image/png', 'image/jpeg']; // se pueden mostrar en el visor
export const ACEPTADOS = [...VISIBLES, MIME_XLSX, MIME_XLS];
export const EXTENSIONES_ACEPTADAS = '.pdf,.png,.jpg,.jpeg,.xlsx,.xls';
export const MAX_MB = 20;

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