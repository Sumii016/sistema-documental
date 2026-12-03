import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ChevronLeft, ChevronRight, ExternalLink, Search, X } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { api, ErrorApi } from '@/api';
import { ACCIONES, COLOR_ACCION, destinoDe, detalleDe, ETIQUETA_ACCION, nombreDe } from '@/lib/acciones';
import { fechaHora } from '@/lib/formato';
import type { Pagina, RegistroAuditoria } from '@/tipos';

const FILTROS = ['usuario', 'accion', 'desde', 'hasta'] as const;
type Filtro = (typeof FILTROS)[number];
type Borrador = Record<Filtro, string>;

const VACIO: Borrador = { usuario: '', accion: '', desde: '', hasta: '' };
const TODAS = 'TODAS'; // el select no acepta valor vacio, asi que "todas" usa esta palabra
const POR_PAGINA = 25;
const COLUMNAS = 5;

interface Estado {
  consulta: string;
  datos: Pagina<RegistroAuditoria> | null;
  error: string | null;
}

/**
 * Columna "Detalle": lo que se tocó (con enlace a su página) y, debajo,
 * la justificación, el motivo o los campos que cambiaron.
 */
function Detalle({ r }: { r: RegistroAuditoria }) {
  const destino = destinoDe(r);
  const nombre = nombreDe(r) ?? (destino ? 'Ver' : null);
  const lineas = detalleDe(r);
  if (!nombre && lineas.length === 0) return <span className="text-muted-foreground">—</span>;
  return (
    <div className="flex min-w-0 max-w-[420px] flex-col gap-0.5">
      {nombre &&
        (destino ? (
          <Link
            to={destino}
            onClick={(e) => e.stopPropagation()} // la fila también lleva ahí: no navegar dos veces
            className="inline-flex min-w-0 items-center gap-1 font-medium text-primary hover:underline"
          >
            <span className="truncate">{nombre}</span>
            <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
          </Link>
        ) : (
          <span className="truncate font-medium">{nombre}</span>
        ))}
      {lineas.map((l) => (
        <span key={l} className="text-xs whitespace-normal text-muted-foreground">
          {l}
        </span>
      ))}
    </div>
  );
}

export default function Actividad() {
  const [params, setParams] = useSearchParams();
  const navegar = useNavigate();

  const [borrador, setBorrador] = useState<Borrador>(() => {
    const inicial = { ...VACIO };
    for (const f of FILTROS) inicial[f] = params.get(f) ?? '';
    return inicial;
  });
  const [estado, setEstado] = useState<Estado | null>(null);

  const consulta = params.toString();
  const cargando = estado?.consulta !== consulta;

  useEffect(() => {
    let vigente = true;
    const q = new URLSearchParams(consulta);
    q.set('porPagina', String(POR_PAGINA));
    if (!q.get('pagina')) q.set('pagina', '1');

    api<Pagina<RegistroAuditoria>>(`/auditoria?${q}`)
      .then((datos) => {
        if (vigente) setEstado({ consulta, datos, error: null });
      })
      .catch((e: unknown) => {
        const mensaje = e instanceof ErrorApi ? e.message : 'No se pudo cargar la actividad.';
        if (vigente) setEstado({ consulta, datos: null, error: mensaje });
      });

    return () => {
      vigente = false;
    };
  }, [consulta]);

  function cambiar(f: Filtro, valor: string) {
    setBorrador((anterior) => ({ ...anterior, [f]: valor }));
  }

  function buscar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const q = new URLSearchParams();
    for (const f of FILTROS) {
      const valor = borrador[f].trim();
      if (valor) q.set(f, valor);
    }
    setParams(q);
  }

  function limpiar() {
    setBorrador({ ...VACIO });
    setParams(new URLSearchParams());
  }

  function irAPagina(n: number) {
    const q = new URLSearchParams(params);
    q.set('pagina', String(n));
    setParams(q);
  }

  const pagina = estado?.datos ?? null;
  const desde = pagina && pagina.total > 0 ? (pagina.pagina - 1) * pagina.porPagina + 1 : 0;
  const hasta = pagina ? desde + pagina.datos.length - 1 : 0;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-4xl font-bold">Actividad</h1>
        <p className="text-muted-foreground">Quién hizo qué y cuándo. Los registros no se pueden modificar ni borrar.</p>
      </div>

      {/* ---- Filtros ---- */}
      <Card className="py-5">
        <CardContent className="px-5">
          <form onSubmit={buscar} className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="grid gap-2">
              <Label htmlFor="a-usuario">Usuario</Label>
              <Input id="a-usuario" placeholder="Parte del correo" value={borrador.usuario}
                onChange={(e) => cambiar('usuario', e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="a-accion">Acción</Label>
              <Select value={borrador.accion || TODAS} onValueChange={(v) => cambiar('accion', v === TODAS ? '' : v)}>
                <SelectTrigger id="a-accion" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={TODAS}>Todas</SelectItem>
                  {ACCIONES.map((a) => (
                    <SelectItem key={a} value={a}>{ETIQUETA_ACCION[a]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="a-desde">Desde</Label>
              <Input id="a-desde" type="date" value={borrador.desde} onChange={(e) => cambiar('desde', e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="a-hasta">Hasta</Label>
              <Input id="a-hasta" type="date" value={borrador.hasta} onChange={(e) => cambiar('hasta', e.target.value)} />
            </div>
            <div className="flex gap-2">
              <Button type="submit" className="flex-1 bg-[#232323] hover:bg-black">
                <Search aria-hidden="true" />
                Buscar
              </Button>
              <Button type="button" variant="outline" onClick={limpiar} aria-label="Limpiar filtros">
                <X aria-hidden="true" />
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {!cargando && estado?.error && (
        <Alert variant="destructive">
          <AlertDescription>{estado.error}</AlertDescription>
        </Alert>
      )}

      {/* ---- Tabla ---- */}
      <Card className="gap-0 overflow-hidden py-0">
        <Table>
          <TableHeader className="bg-muted/60">
            <TableRow>
              <TableHead className="px-4">Fecha y hora</TableHead>
              <TableHead>Usuario</TableHead>
              <TableHead>Acción</TableHead>
              <TableHead>Detalle</TableHead>
              <TableHead className="pr-4">IP</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {cargando &&
              Array.from({ length: 6 }, (_, i) => (
                <TableRow key={`carga-${i}`}>
                  <TableCell colSpan={COLUMNAS} className="px-4">
                    <Skeleton className="h-6 w-full" />
                  </TableCell>
                </TableRow>
              ))}

            {!cargando && pagina?.datos.length === 0 && (
              <TableRow>
                <TableCell colSpan={COLUMNAS} className="py-12 text-center text-muted-foreground">
                  No hay actividad con esos filtros.
                </TableCell>
              </TableRow>
            )}

            {!cargando &&
              pagina?.datos.map((r) => {
                const destino = destinoDe(r);
                return (
                // clic en cualquier parte de la fila: abre el documento (o departamento) relacionado
                <TableRow
                  key={r.id}
                  onClick={destino ? () => navegar(destino) : undefined}
                  className={destino ? 'cursor-pointer' : undefined}
                  title={destino ? 'Abrir' : undefined}
                >
                  <TableCell className="px-4 tabular-nums">
                    <time dateTime={r.ocurridoEn}>{fechaHora(r.ocurridoEn)}</time>
                  </TableCell>
                  <TableCell className="font-medium">{r.usuario ?? '—'}</TableCell>
                  <TableCell>
                    <Badge variant="outline" className={cn('border-transparent', COLOR_ACCION[r.accion])}>
                      {ETIQUETA_ACCION[r.accion] ?? r.accion}
                    </Badge>
                  </TableCell>
                  <TableCell><Detalle r={r} /></TableCell>
                  <TableCell className="pr-4 text-muted-foreground tabular-nums">{r.ip ?? '—'}</TableCell>
                </TableRow>
                );
              })}
          </TableBody>
        </Table>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-sm text-muted-foreground">
          <span>{pagina ? `Mostrando ${desde}–${hasta} de ${pagina.total} registros` : ' '}</span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={!pagina || pagina.pagina <= 1 || cargando}
              onClick={() => pagina && irAPagina(pagina.pagina - 1)}>
              <ChevronLeft aria-hidden="true" />
              Anterior
            </Button>
            <span className="px-2 tabular-nums">
              {pagina && pagina.totalPaginas > 0 ? `Página ${pagina.pagina} de ${pagina.totalPaginas}` : ''}
            </span>
            <Button variant="outline" size="sm" disabled={!pagina || pagina.pagina >= pagina.totalPaginas || cargando}
              onClick={() => pagina && irAPagina(pagina.pagina + 1)}>
              Siguiente
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}