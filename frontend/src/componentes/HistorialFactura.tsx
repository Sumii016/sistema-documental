import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { api } from '@/api';
import { COLOR_ACCION, ETIQUETA_ACCION } from '@/lib/acciones';
import { fechaHora } from '@/lib/formato';
import type { Pagina, RegistroAuditoria } from '@/tipos';

interface Estado {
  id: string;
  registros: RegistroAuditoria[] | null;
}

// quien subio, vio y descargo esta factura (solo se muestra a ADMIN)
export default function HistorialFactura({ id }: { id: string }) {
  const [estado, setEstado] = useState<Estado | null>(null);
  const cargando = estado?.id !== id;

  useEffect(() => {
    let vigente = true;
    api<Pagina<RegistroAuditoria>>(`/auditoria?entidad=factura&entidadId=${id}&porPagina=50`)
      .then((p) => {
        if (vigente) setEstado({ id, registros: p.datos });
      })
      .catch(() => {
        if (vigente) setEstado({ id, registros: null });
      });
    return () => {
      vigente = false;
    };
  }, [id]);

   return (
    <Card>
      <CardHeader>
        <CardTitle className="font-display text-xl">Historial</CardTitle>
      </CardHeader>
      <CardContent>
        {cargando ? (
          <Skeleton className="h-24 w-full" />
        ) : !estado?.registros ? (
          <p className="text-sm text-muted-foreground">No se pudo cargar el historial.</p>
        ) : estado.registros.length === 0 ? (
          <p className="text-sm text-muted-foreground">Sin actividad registrada.</p>
        ) : (
          <ol className="flex flex-col gap-3">
            {estado.registros.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="flex min-w-0 items-center gap-2">
                  <Badge variant="outline" className={cn('border-transparent', COLOR_ACCION[r.accion])}>
                    {ETIQUETA_ACCION[r.accion] ?? r.accion}
                  </Badge>
                  <span className="truncate font-medium">{r.usuario ?? '—'}</span>
                </span>
                <time dateTime={r.ocurridoEn} className="tabular-nums text-muted-foreground">
                  {fechaHora(r.ocurridoEn)}
                </time>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}