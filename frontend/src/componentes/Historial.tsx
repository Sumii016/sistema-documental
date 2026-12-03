import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/api';
import { detalleDe, ETIQUETA_ACCION } from '@/lib/acciones';
import { fechaHora } from '@/lib/formato';
import type { Pagina, RegistroAuditoria } from '@/tipos';

interface Estado {
  clave: string;
  registros: RegistroAuditoria[] | null;
}

/** Quién vio, descargó o cambió este documento (solo ADMIN: la ruta /auditoria lo exige) */
export default function Historial({ entidad, id }: { entidad: string; id: string }) {
  const clave = `${entidad}:${id}`;
  const [estado, setEstado] = useState<Estado | null>(null);
  const cargando = estado?.clave !== clave;

  useEffect(() => {
    let vigente = true;
    const q = new URLSearchParams({ entidad, entidadId: id, porPagina: '50' });
    api<Pagina<RegistroAuditoria>>(`/auditoria?${q}`)
      .then((p) => vigente && setEstado({ clave, registros: p.datos }))
      .catch(() => vigente && setEstado({ clave, registros: null }));
    return () => {
      vigente = false;
    };
  }, [clave, entidad, id]);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3">
        <CardTitle className="font-display text-xl">Historial</CardTitle>
        {estado?.registros && estado.registros.length > 0 && !cargando && (
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
            {estado.registros.length === 50 ? 'últimos 50' : estado.registros.length}
          </span>
        )}
      </CardHeader>
      <CardContent>
        {cargando ? (
          <Skeleton className="h-24 w-full" />
        ) : !estado?.registros ? (
          <p className="text-sm text-muted-foreground">No se pudo cargar el historial.</p>
        ) : estado.registros.length === 0 ? (
          <p className="text-sm text-muted-foreground">Sin actividad todavía.</p>
        ) : (
          // Lista con su propia barra de desplazamiento: no alarga la página.
          // tabIndex + aria-label: se puede bajar con el teclado (flechas) después de enfocarla con Tab.
          <ol
            tabIndex={0}
            aria-label="Historial del documento"
            className="-mr-2 flex max-h-80 flex-col gap-3 overflow-y-auto pr-2 [scrollbar-width:thin] focus-visible:outline-2 focus-visible:outline-ring"
          >
            {estado.registros.map((r) => (
              <li key={r.id} className="flex flex-col border-l-2 border-primary/40 pl-3 text-sm">
                <span className="font-medium">{ETIQUETA_ACCION[r.accion] ?? r.accion}</span>
                <span className="text-muted-foreground">
                  {r.usuario ?? 'Sistema'} · {fechaHora(r.ocurridoEn)}
                </span>
                {/* justificación, motivo del rechazo o qué cambió */}
                {detalleDe(r).map((l) => (
                  <span key={l} className="mt-0.5 text-xs text-slate-700">{l}</span>
                ))}
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}