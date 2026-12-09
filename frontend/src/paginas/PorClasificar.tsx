import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Check, ChevronLeft, ChevronRight, Inbox, Sparkles, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { MosaicoArchivo } from '@/componentes/TablaDocumentos';
import { api, ErrorApi } from '@/api';
import { fechaHora } from '@/lib/formato';
import { arbolActivo, arbolPermitido, pedirArbol, type Arbol } from '@/lib/modulos';
import { useSesion } from '@/sesion';
import type { Documento, Pagina } from '@/tipos';

/** Un documento "Otro" con el tipo que el sistema reconoció al leerlo */
type PorClasificar = Documento & {
  tipoSugeridoCodigo: string;
  tipoSugerido: string;
  motivoSugerencia: string | null;
};

const POR_PAGINA = 25;

/**
 * Bandeja "Por clasificar": lo que se subió como "Otro" (sobre todo en carga masiva) y que,
 * al leerlo, parece otro tipo. El sistema NUNCA cambia el tipo solo: aquí se acepta,
 * se elige otro tipo o se descarta la sugerencia. El backend revisa los permisos.
 */
export default function PorClasificar() {
  const { departamentos } = useSesion();
  const [pagina, setPagina] = useState(1);
  const [version, setVersion] = useState(0);
  const [estado, setEstado] = useState<{ clave: string; datos: Pagina<PorClasificar> } | null>(null);
  const [arbol, setArbol] = useState<Arbol | null>(null);
  const [elegido, setElegido] = useState<Record<string, string>>({}); // documento -> tipo elegido a mano
  const [ocupado, setOcupado] = useState<string | null>(null);
  const clave = `${pagina}-${version}`;
  const cargando = estado?.clave !== clave;
  const datos = estado?.datos ?? null;

  useEffect(() => {
    let vigente = true;
    api<Pagina<PorClasificar>>(`/documentos/por-clasificar?pagina=${pagina}&porPagina=${POR_PAGINA}`)
      .then((d) => vigente && setEstado({ clave: `${pagina}-${version}`, datos: d }))
      .catch(() => {
        if (!vigente) return;
        setEstado({ clave: `${pagina}-${version}`, datos: { datos: [], total: 0, pagina, porPagina: POR_PAGINA, totalPaginas: 0 } });
        toast.error('No se pudo cargar la bandeja.');
      });
    return () => {
      vigente = false;
    };
  }, [pagina, version]);

  useEffect(() => {
    pedirArbol()
      .then((a) => setArbol(arbolActivo(a)))
      .catch(() => setArbol({ modulos: [], sueltos: [] }));
  }, []);

  /** Tipos que puedo usar en el departamento del documento (sin "Otro") */
  function opciones(departamentoId: string) {
    if (!arbol) return [];
    const permitido = arbolPermitido(arbol, departamentos.find((d) => d.id === departamentoId)?.tipoIds);
    return [
      ...permitido.modulos.flatMap((m) => m.tipos.map((t) => ({ codigo: t.codigo, texto: `${m.nombre} › ${t.nombre}` }))),
      ...permitido.sueltos.map((t) => ({ codigo: t.codigo, texto: t.nombre })),
    ].filter((o) => o.codigo !== 'OTR');
  }

  async function clasificar(d: PorClasificar, tipo: string | null) {
    setOcupado(d.id);
    try {
      await api(`/documentos/${d.id}/clasificacion`, { method: 'PATCH', body: JSON.stringify({ tipo }) });
      toast.success(tipo ? 'Clasificado. Se vuelve a leer con los campos de su tipo.' : 'Sugerencia descartada.');
      setVersion((v) => v + 1);
    } catch (err) {
      toast.error(err instanceof ErrorApi ? err.message : 'No se pudo clasificar.');
    } finally {
      setOcupado(null);
    }
  }

  /** Acepta todas las sugerencias de esta página, una tras otra */
  async function aceptarTodas() {
    if (!datos) return;
    setOcupado('todas');
    let bien = 0;
    const errores: string[] = [];
    for (const d of datos.datos) {
      try {
        await api(`/documentos/${d.id}/clasificacion`, {
          method: 'PATCH',
          body: JSON.stringify({ tipo: elegido[d.id] ?? d.tipoSugeridoCodigo }),
        });
        bien++;
      } catch (err) {
        errores.push(`${d.nombreOriginal}: ${err instanceof ErrorApi ? err.message : 'error'}`);
      }
    }
    setOcupado(null);
    setVersion((v) => v + 1);
    if (bien) toast.success(`${bien} documento(s) clasificados.`);
    if (errores.length) toast.error(`No se pudieron clasificar ${errores.length}: ${errores.slice(0, 3).join(' · ')}`);
  }

  const vacio = !cargando && datos?.datos.length === 0;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-bold">Por clasificar</h1>
          <p className="text-muted-foreground">
            Documentos subidos como “Otro” que, al leerlos, parecen de otro tipo. Revisa la sugerencia y acéptala, elige
            otro tipo o descártala.
          </p>
        </div>
        {datos && datos.datos.length > 0 && (
          <Button size="lg" onClick={() => void aceptarTodas()} disabled={ocupado !== null}>
            <Check aria-hidden="true" />
            {ocupado === 'todas' ? 'Clasificando…' : `Aceptar todos (${datos.datos.length})`}
          </Button>
        )}
      </div>

      {/* Una tarjeta por documento: qué es, dónde está, qué parece y qué hacer */}
      {cargando ? (
        <div className="flex flex-col gap-3">
          {[0, 1, 2].map((k) => (
            <Skeleton key={k} className="h-28 w-full rounded-xl" />
          ))}
        </div>
      ) : vacio ? (
        <Card className="items-center gap-2 py-14 text-center text-muted-foreground">
          <Inbox className="size-8" aria-hidden="true" />
          <p className="font-medium">No hay documentos por clasificar.</p>
          <p className="text-sm">Cuando la lectura reconozca un documento subido como “Otro”, aparecerá aquí.</p>
        </Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {datos?.datos.map((d) => {
            const tipo = elegido[d.id] ?? d.tipoSugeridoCodigo;
            const lista = opciones(d.departamentoId);
            const cambiado = tipo !== d.tipoSugeridoCodigo;
            return (
              <li key={d.id}>
                <Card className="gap-0 py-0">
                  <div className="grid gap-4 p-4 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(260px,auto)] xl:items-center">
                    {/* 1. El documento */}
                    <Link to={`/documentos/${d.id}`} className="group flex min-w-0 items-start gap-3">
                      <MosaicoArchivo mime={d.mimeType} />
                      <div className="min-w-0">
                        <p className="break-words font-semibold group-hover:underline">{d.nombreOriginal}</p>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                          {[d.numeroDocumento, d.nombre].filter(Boolean).join(' · ') || 'Sin datos leídos'}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {d.departamento}
                          {d.carpeta && ` › ${d.carpeta}`} · {fechaHora(d.subidoEn)}
                        </p>
                      </div>
                    </Link>

                    {/* 2. Lo que parece, y por qué */}
                    <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2">
                      <p className="flex items-center gap-1.5 text-sm text-sky-900">
                        <Sparkles className="size-4 shrink-0" aria-hidden="true" />
                        Parece: <strong>{d.tipoSugerido}</strong>
                      </p>
                      {d.motivoSugerencia && <p className="mt-0.5 text-xs text-sky-800/80">{d.motivoSugerencia}</p>}
                    </div>

                    {/* 3. Qué hacer */}
                    <div className="flex flex-col gap-2 md:col-span-2 xl:col-span-1">
                      <Select
                        value={tipo}
                        onValueChange={(v) => setElegido((e) => ({ ...e, [d.id]: v }))}
                        disabled={ocupado !== null}
                      >
                        <SelectTrigger className="w-full" aria-label={`Tipo de ${d.nombreOriginal}`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {/* el sugerido siempre aparece, aunque no esté en mi lista (el backend decide) */}
                          {!lista.some((o) => o.codigo === d.tipoSugeridoCodigo) && (
                            <SelectItem value={d.tipoSugeridoCodigo}>{d.tipoSugerido}</SelectItem>
                          )}
                          {lista.map((o) => (
                            <SelectItem key={o.codigo} value={o.codigo}>{o.texto}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <div className="flex gap-2">
                        <Button className="flex-1" size="sm" onClick={() => void clasificar(d, tipo)} disabled={ocupado !== null}>
                          <Check aria-hidden="true" />
                          {cambiado ? 'Guardar tipo' : 'Aceptar'}
                        </Button>
                        <Button
                          className="flex-1"
                          size="sm"
                          variant="outline"
                          onClick={() => void clasificar(d, null)}
                          disabled={ocupado !== null}
                          aria-label={`Dejar como Otro: ${d.nombreOriginal}`}
                        >
                          <X aria-hidden="true" />
                          Dejar como Otro
                        </Button>
                      </div>
                    </div>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      {datos && datos.totalPaginas > 1 && (
        <div className="flex items-center justify-end gap-3 text-sm">
          <span className="text-muted-foreground">
            Página {datos.pagina} de {datos.totalPaginas} · {datos.total} documento(s)
          </span>
          <Button variant="outline" size="icon" disabled={pagina <= 1} onClick={() => setPagina((p) => p - 1)} aria-label="Página anterior">
            <ChevronLeft aria-hidden="true" />
          </Button>
          <Button variant="outline" size="icon" disabled={pagina >= datos.totalPaginas} onClick={() => setPagina((p) => p + 1)} aria-label="Página siguiente">
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      )}
    </div>
  );
}