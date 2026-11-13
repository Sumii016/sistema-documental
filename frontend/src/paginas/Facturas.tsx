import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Plus, Search, X } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import EstadoLectura from '@/componentes/EstadoLectura';
import {
  AccionesDocumento, FilasCargando, FilaVacia, MosaicoArchivo, Paginacion, Tercero,
} from '@/componentes/TablaDocumentos';
import { api, ErrorApi } from '@/api';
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
const COLUMNAS = 5;

interface Estado {
  consulta: string;
  datos: Pagina<Documento> | null;
  error: string | null;
}

export default function Facturas() {
  const { departamentos } = useSesion();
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
  const hayFiltros = FILTROS.some((f) => params.get(f));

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

  const pagina = estado?.datos ?? null;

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

      {/* ---- Tabla (estilo del bloque Table 01) ---- */}
      <Card className="gap-0 overflow-hidden py-0">
        <CardHeader className="gap-1 px-5 pb-4 pt-5">
          <CardTitle className="text-base">Lista de facturas</CardTitle>
          <CardDescription>
            {hayFiltros ? 'Resultados con los filtros aplicados.' : 'Las más recientes primero.'}
          </CardDescription>
        </CardHeader>

        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="px-5 text-xs font-semibold text-foreground">Factura</TableHead>
              <TableHead className="text-xs font-semibold text-foreground">Cliente / proveedor</TableHead>
              <TableHead className="hidden text-xs font-semibold text-foreground md:table-cell">Departamento</TableHead>
              <TableHead className="hidden text-xs font-semibold text-foreground sm:table-cell">Lectura</TableHead>
              <TableHead className="w-14 pr-5 text-right text-xs font-semibold text-foreground">
                <span className="sr-only sm:not-sr-only">Acción</span>
              </TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {cargando && <FilasCargando columnas={COLUMNAS} />}

            {!cargando && pagina?.datos.length === 0 && (
              <FilaVacia
                columnas={COLUMNAS}
                titulo={hayFiltros ? 'No hay facturas con esos filtros' : 'Todavía no hay facturas'}
                detalle={
                  hayFiltros
                    ? 'Prueba con otro número, RTN o un rango de fechas más amplio.'
                    : 'Cuando se suba una factura en alguno de tus departamentos, aparecerá aquí.'
                }
                accion={
                  hayFiltros ? (
                    <Button variant="outline" size="sm" onClick={limpiar}>
                      <X aria-hidden="true" />
                      Quitar filtros
                    </Button>
                  ) : puedeSubir ? (
                    <Button asChild size="sm">
                      <Link to="/subir?tipo=FAC">
                        <Plus aria-hidden="true" />
                        Subir factura
                      </Link>
                    </Button>
                  ) : null
                }
              />
            )}

            {!cargando &&
              pagina?.datos.map((d) => (
                <TableRow key={d.id}>
                  {/* Factura: cuadrito del formato, número y fecha debajo */}
                  <TableCell className="px-5 py-3">
                    <Link to={`/documentos/${d.id}`} className="group flex items-center gap-3">
                      <MosaicoArchivo mime={d.mimeType} />
                      <span className="min-w-0">
                        <span className="block font-semibold tabular-nums text-foreground group-hover:underline">
                          {d.numeroDocumento ?? <span className="font-normal text-muted-foreground">Sin número</span>}
                        </span>
                        <span className="text-xs tabular-nums text-muted-foreground">
                          {d.fechaDocumento ? fecha(d.fechaDocumento) : 'Sin fecha'}
                        </span>
                      </span>
                    </Link>
                  </TableCell>
                  <TableCell>
                    <Tercero nombre={d.nombre} rtn={d.rtn} />
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">{d.departamento}</TableCell>
                  <TableCell className="hidden sm:table-cell">
                    <EstadoLectura estado={d.estadoLectura} />
                  </TableCell>
                  <TableCell className="pr-5 text-right">
                    <AccionesDocumento d={d} />
                  </TableCell>
                </TableRow>
              ))}
          </TableBody>
        </Table>

        <Paginacion pagina={pagina} cargando={cargando} nombre="facturas" alCambiar={irAPagina} />
      </Card>

      <p className="text-xs text-muted-foreground">Cada vista y descarga queda registrada en el historial de actividad.</p>
    </div>
  );
}