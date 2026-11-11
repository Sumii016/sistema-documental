import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/api';
import { ETIQUETA_ACCION } from '@/lib/acciones';
import { fechaHora } from '@/lib/formato';
import type { Pagina, RegistroAuditoria } from '@/tipos';

interface Estado {
  clave: string;
  registros: RegistroAuditoria[] | null;
}

/** Quien vio, descargo o cambio este documento (solo ADMIN: la ruta /auditoria lo exige) */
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
      <CardHeader>
        <CardTitle className="font-display text-xl">Historial</CardTitle>
      </CardHeader>
      <CardContent>
        {cargando ? (
          <Skeleton className="h-24 w-full" />
        ) : !estado?.registros ? (
          <p className="text-sm text-muted-foreground">No se pudo cargar el historial.</p>
        ) : estado.registros.length === 0 ? (
          <p className="text-sm text-muted-foreground">Sin actividad todavía.</p>
        ) : (
          <ol className="flex flex-col gap-3">
            {estado.registros.map((r) => (
              <li key={r.id} className="flex flex-col border-l-2 border-primary/40 pl-3 text-sm">
                <span className="font-medium">{ETIQUETA_ACCION[r.accion] ?? r.accion}</span>
                <span className="text-muted-foreground">
                  {r.usuario ?? 'Sistema'} · {fechaHora(r.ocurridoEn)}
                </span>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}