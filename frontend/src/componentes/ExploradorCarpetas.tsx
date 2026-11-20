import { useEffect, useState } from 'react';
import { ChevronRight, Folder, Home } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/api';

// GET /carpetas/contenido?departamentoId=&carpetaId=  (el backend revisa que sea MI departamento)
export interface Tramo {
  id: string;
  nombre: string;
}
export interface Contenido {
  departamento: Tramo;
  carpeta: Tramo | null;
  ruta: Tramo[];
  carpetas: Tramo[];
}

export function pedirContenido(departamentoId: string, carpetaId: string) {
  const q = new URLSearchParams({ departamentoId });
  if (carpetaId) q.set('carpetaId', carpetaId);
  return api<Contenido>(`/carpetas/contenido?${q}`);
}

export const textoRuta = (ruta: Tramo[]) => ruta.map((t) => t.nombre).join(' › ');

interface Cargado {
  clave: string;
  contenido: Contenido | null;
}

/**
 * Diálogo para recorrer las carpetas de un departamento y elegir una.
 * Lo usan "Carpeta" al subir (SelectorCarpeta), "Mover a carpeta…" (documentos)
 * y "Mover a…" (carpetas). carpetaId vacío = la raíz del departamento.
 */
export default function ExploradorCarpetas({
  abierto, alCerrar, departamentoId, inicio, titulo, descripcion, deshabilitar, ocultar, departamentos, ocupado, alElegir,
}: {
  abierto: boolean;
  alCerrar: () => void;
  departamentoId: string;
  inicio: string; // carpeta donde empieza
  titulo: string;
  descripcion: string;
  /** carpeta que no se puede elegir (donde ya está lo que se mueve) */
  deshabilitar?: string;
  /** carpeta que no se muestra (la que se está moviendo: no puede ir dentro de sí misma) */
  ocultar?: string;
  /** solo ADMIN: si viene, se puede cambiar de departamento */
  departamentos?: { id: string; nombre: string }[];
  ocupado?: boolean;
  alElegir: (carpetaId: string, ruta: string, departamentoId: string) => void;
}) {
  const [depto, setDepto] = useState(departamentoId);
  const [navegando, setNavegando] = useState(inicio);
  const [vista, setVista] = useState<Cargado | null>(null);
  const clave = `${depto}:${navegando}`;

  // Cada vez que se abre, empieza en "inicio" y en su departamento
  const [abiertoAntes, setAbiertoAntes] = useState(abierto);
  if (abierto !== abiertoAntes) {
    setAbiertoAntes(abierto);
    if (abierto) {
      setDepto(departamentoId);
      setNavegando(inicio);
    }
  }

  useEffect(() => {
    if (!abierto || !depto) return;
    let vigente = true;
    pedirContenido(depto, navegando)
      .then((c) => vigente && setVista({ clave, contenido: c }))
      .catch(() => vigente && setVista({ clave, contenido: null }));
    return () => {
      vigente = false;
    };
  }, [abierto, clave, depto, navegando]);

  const cargando = vista?.clave !== clave;
  const contenido = cargando ? null : (vista?.contenido ?? null);
  const carpetas = contenido?.carpetas.filter((c) => c.id !== ocultar) ?? [];
  const esLaMisma = deshabilitar !== undefined && depto === departamentoId && navegando === deshabilitar;

  function cambiarDepto(id: string) {
    setDepto(id);
    setNavegando(''); // en otro departamento se empieza en la raíz
  }

  return (
    <Dialog open={abierto} onOpenChange={(a) => !a && !ocupado && alCerrar()}>
      <DialogContent className="gap-4 sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription>{descripcion}</DialogDescription>
        </DialogHeader>

        {/* Solo ADMIN: elegir departamento */}
        {departamentos && departamentos.length > 1 && (
          <Select value={depto} onValueChange={cambiarDepto} disabled={ocupado}>
            <SelectTrigger className="w-full" aria-label="Departamento destino">
              <SelectValue placeholder="Departamento" />
            </SelectTrigger>
            <SelectContent>
              {departamentos.map((d) => (
                <SelectItem key={d.id} value={d.id}>
                  {d.nombre}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {/* Ruta: dónde estoy */}
        <nav aria-label="Ruta" className="flex flex-wrap items-center gap-1 text-sm">
          <button
            type="button"
            onClick={() => setNavegando('')}
            className="flex items-center gap-1 rounded px-1.5 py-0.5 font-medium hover:bg-muted"
          >
            <Home className="size-3.5" aria-hidden="true" />
            {contenido?.departamento.nombre ?? 'Departamento'}
          </button>
          {contenido?.ruta.map((t, i) => {
            const ultima = i === contenido.ruta.length - 1;
            return (
              <span key={t.id} className="flex items-center gap-1">
                <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
                {ultima ? (
                  <span aria-current="location" className="px-1.5 py-0.5 font-semibold">{t.nombre}</span>
                ) : (
                  <button type="button" onClick={() => setNavegando(t.id)} className="rounded px-1.5 py-0.5 hover:bg-muted">
                    {t.nombre}
                  </button>
                )}
              </span>
            );
          })}
        </nav>

        {/* Subcarpetas */}
        <div className="max-h-72 min-h-40 overflow-y-auto rounded-lg border">
          {cargando && (
            <div className="flex flex-col gap-2 p-3">
              {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-8 w-full" />)}
            </div>
          )}
          {!cargando && !contenido && <p className="p-4 text-sm text-destructive">No se pudo abrir la carpeta.</p>}
          {contenido && carpetas.length === 0 && (
            <p className="p-4 text-center text-sm text-muted-foreground">No tiene subcarpetas.</p>
          )}
          {carpetas.length > 0 && (
            <ul className="flex flex-col divide-y">
              {carpetas.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => setNavegando(c.id)}
                    className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm hover:bg-muted/60"
                  >
                    <Folder className="size-4 shrink-0 fill-amber-100 text-amber-600" aria-hidden="true" />
                    <span className="flex-1 truncate">{c.nombre}</span>
                    <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {esLaMisma && <p className="text-xs text-muted-foreground">Ya está aquí. Elige otra carpeta.</p>}

        <DialogFooter className="gap-2 sm:justify-between">
          <Button type="button" variant="outline" disabled={ocupado} onClick={alCerrar}>
            Cancelar
          </Button>
          <Button
            type="button"
            disabled={cargando || !contenido || esLaMisma || ocupado}
            onClick={() => alElegir(navegando, contenido ? textoRuta(contenido.ruta) : '', depto)}
          >
            {ocupado
              ? 'Guardando…'
              : navegando
                ? `Elegir "${contenido?.carpeta?.nombre ?? '…'}"`
                : 'Elegir la raíz'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}