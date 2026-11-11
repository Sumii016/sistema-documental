import { cn } from '@/lib/utils';
import { ESTADO_LECTURA } from '@/lib/documentos';
import type { EstadoLectura as Estado } from '@/tipos';

// etiqueta de color con el estado de la lectura automatica
export default function EstadoLectura({ estado }: { estado: Estado }) {
    const { texto, clase } = ESTADO_LECTURA[estado];
    return (
        <span className={cn('inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap', clase)}>
            {texto}
        </span>
    );
}