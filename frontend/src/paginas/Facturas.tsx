import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ChevronLeft, ChevronRight, Download, Eye, MoreHorizontal, Plus, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import EstadoLectura from '@/componentes/EstadoLectura';
import { api, apiArchivo, ErrorApi, guardarArchivo } from '@/api';
import { FECHA_INICIO, hoy } from '@/lib/documentos';
import { fecha } from '@/lib/formato';
import { useSesion } from '@/sesion';
import type { Documento, Pagina } from '@/tipos';

// las facturas son documentos de tipo FAC: se buscan con GET /documentos/buscar?tipo=FAC
const FILTROS = ['q', 'departamentoId', 'desde', 'hasta'] as const;
type Filtro = (typeof FILTROS)[number];
type Borrador = Record<Filtro, string>;

const VACIO: Borrador = { q: '', departamentoId: '', desde: '', hasta: '' };
const TODOS = 'todos'; // valor del selector cuando no se filtra por departamento
const POR_PAGINA = 20;
const COLUMNAS = 7;

interface Estado {
  consulta: string;
  datos: Pagina<Documento> | null;
  error: string | null;
}

export default function Facturas() {
  const { departamentos, permisosEn } = useSesion();
  const [params, setParams] = useSearchParams();

  // lo que se esta escribiendo en los filtros (aun sin buscar)
  const [borrador, setBorrador] = useState<Borrador>(() => {
    const inicial = { ...VACIO };
    for (const f of FILTROS) inicial[f] = params.get(f) ?? '';
    return inicial;
  });
  const [estado, setEstado] = useState<Estado | null>(null);

  const consulta = params.toString();
  const cargando = estado?.consulta !== consulta;
  const puedeSubir = departamentos.some((d) => d.puedeSubir);

  // cada vez que cambia la URL, se pide la lista al backend
  useEffect(() => {
    let vigente = true; // ignora respuestas viejas si se busca otra vez rapido
    const q = new URLSearchParams(consulta);
    q.set('tipo', 'FAC');
    q.set('porPagina', String(POR_PAGINA));
    if (!q.get('pagina')) q.set('pagina', '1');

    api<Pagina<Documento>>(`/documentos/buscar?${q}`)
      .then((datos) => {
        if (vigente) setEstado({ consulta, datos, error: null });
      })
      .catch((e: unknown) => {
        const mensaje = e instanceof ErrorApi ? e.message : 'No se pudo cargar la lista.';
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
    setParams(q); // una busqueda nueva empieza en la pagina 1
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

  async function descargar(d: Documento) {
    try {
      const archivo = await apiArchivo(`/documentos/${d.id}/descarga`);
      guardarArchivo(archivo, d.nombreOriginal);
    } catch {
      toast.error('No se pudo descargar el documento.');
    }
  }

  const pagina = estado?.datos ?? null;
  const desde = pagina && pagina.total > 0 ? (pagina.pagina - 1) * pagina.porPagina + 1 : 0;
  const hasta = pagina ? desde + pagina.datos.length - 1 : 0;

  return (
    <div className="flex flex-col gap-6">
      {/* ---- Título ---- */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-bold">Facturas</h1>
          <p className="text-muted-foreground">
            Busca por número, RTN o nombre del cliente o proveedor. Solo ves las de tus departamentos.
          </p>
        </div>
        {puedeSubir && (
          <Button asChild size="lg">
            <Link to="/subir?tipo=FAC">
              <Plus aria-hidden="true" />
              Subir factura
            </Link>
          </Button>
        )}
      </div>

      {/* ---- Filtros ---- */}
      <Card className="py-5">
        <CardContent className="px-5">
          <form onSubmit={buscar} className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="grid gap-2 lg:col-span-2">
              <Label htmlFor="f-q">Número, RTN o nombre</Label>
              <Input
                id="f-q"
                placeholder="000-001-01-…  ·  0801…  ·  Taller…"
                value={borrador.q}
                onChange={(e) => cambiar('q', e.target.value)}
                minLength={2}
                maxLength={100}
              />
            </div>
            {departamentos.length > 1 && (
              <div className="grid gap-2">
                <Label htmlFor="f-departamento">Departamento</Label>
                <Select
                  value={borrador.departamentoId || TODOS}
                  onValueChange={(v) => cambiar('departamentoId', v === TODOS ? '' : v)}
                >
                  <SelectTrigger id="f-departamento" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={TODOS}>Todos los míos</SelectItem>
                    {departamentos.map((d) => (
                      <SelectItem key={d.id} value={d.id}>{d.nombre}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="grid gap-2">
              <Label htmlFor="f-desde">Subidas desde</Label>
              <Input
                id="f-desde"
                type="date"
                min={FECHA_INICIO}
                max={borrador.hasta || hoy()}
                value={borrador.desde}
                onChange={(e) => cambiar('desde', e.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="f-hasta">Hasta</Label>
              <Input
                id="f-hasta"
                type="date"
                min={borrador.desde || FECHA_INICIO}
                max={hoy()}
                value={borrador.hasta}
                onChange={(e) => cambiar('hasta', e.target.value)}
              />
            </div>
            <div className="flex gap-2 lg:col-start-5">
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
              <TableHead className="px-4">Número</TableHead>
              <TableHead>Cliente / proveedor</TableHead>
              <TableHead>RTN</TableHead>
              <TableHead>Fecha</TableHead>
              <TableHead>Departamento</TableHead>
              <TableHead>Lectura</TableHead>
              <TableHead className="w-12"><span className="sr-only">Acciones</span></TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {cargando &&
              Array.from({ length: 5 }, (_, i) => (
                <TableRow key={`carga-${i}`}>
                  <TableCell colSpan={COLUMNAS} className="px-4">
                    <Skeleton className="h-6 w-full" />
                  </TableCell>
                </TableRow>
              ))}

            {!cargando && pagina?.datos.length === 0 && (
              <TableRow>
                <TableCell colSpan={COLUMNAS} className="py-12 text-center text-muted-foreground">
                  No hay facturas con esos filtros.
                </TableCell>
              </TableRow>
            )}

            {!cargando &&
              pagina?.datos.map((d) => (
                <TableRow key={d.id}>
                  <TableCell className="px-4 font-semibold tabular-nums">
                    <Link to={`/documentos/${d.id}`} className="hover:underline">
                      {d.numeroDocumento ?? <span className="font-normal text-muted-foreground">Sin número</span>}
                    </Link>
                  </TableCell>
                  <TableCell>{d.nombre ?? '—'}</TableCell>
                  <TableCell className="tabular-nums text-muted-foreground">{d.rtn ?? '—'}</TableCell>
                  <TableCell className="tabular-nums">{d.fechaDocumento ? fecha(d.fechaDocumento) : '—'}</TableCell>
                  <TableCell className="text-muted-foreground">{d.departamento}</TableCell>
                  <TableCell><EstadoLectura estado={d.estadoLectura} /></TableCell>
                  <TableCell className="pr-4 text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label={`Acciones de ${d.numeroDocumento ?? d.nombreOriginal}`}>
                          <MoreHorizontal aria-hidden="true" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem asChild>
                          <Link to={`/documentos/${d.id}`}>
                            <Eye aria-hidden="true" />
                            Ver documento
                          </Link>
                        </DropdownMenuItem>
                        {permisosEn(d.departamentoId)?.puedeDescargar && (
                          <DropdownMenuItem onSelect={() => descargar(d)}>
                            <Download aria-hidden="true" />
                            Descargar
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
          </TableBody>
        </Table>

        {/* ---- Paginación ---- */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-sm text-muted-foreground">
          <span>{pagina ? `Mostrando ${desde}–${hasta} de ${pagina.total} facturas` : ' '}</span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={!pagina || pagina.pagina <= 1 || cargando}
              onClick={() => pagina && irAPagina(pagina.pagina - 1)}
            >
              <ChevronLeft aria-hidden="true" />
              Anterior
            </Button>
            <span className="px-2 tabular-nums">
              {pagina && pagina.totalPaginas > 0 ? `Página ${pagina.pagina} de ${pagina.totalPaginas}` : ''}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={!pagina || pagina.pagina >= pagina.totalPaginas || cargando}
              onClick={() => pagina && irAPagina(pagina.pagina + 1)}
            >
              Siguiente
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
        </div>
      </Card>

      <p className="text-xs text-muted-foreground">Cada vista y descarga queda registrada en el historial de actividad.</p>
    </div>
  );
}