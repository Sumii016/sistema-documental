import { cn } from '@/lib/utils';
import { ESTADO_APROBACION } from '@/lib/documentos';
import type { EstadoAprobacion as Estado } from '@/tipos';

// etiqueta "Por aprobar" o "Rechazado". Si está aprobado no muestra nada (es lo normal)
export default function EstadoAprobacion({ estado, className }: { estado: Estado; className?: string }) {
  const info = ESTADO_APROBACION[estado];
  if (!info) return null;
  return (
    <span
      className={cn(
        'inline-flex shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap',
        info.clase,
        className,
      )}
    >
      {info.texto}
    </span>
  );
}