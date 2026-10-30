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
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { api, apiArchivo, ErrorApi, guardarArchivo } from '@/api';
import { dinero, fecha, nombreArchivo } from '@/lib/formato';
import { useSesion } from '@/sesion';
import type { FacturaPorCobrar, Pagina } from '@/tipos';

const FILTROS = ['numero', 'cliente', 'vendedor', 'desde', 'hasta'] as const;
type Filtro = (typeof FILTROS)[number];
type Borrador = Record<Filtro, string>;

const VACIO: Borrador = { numero: '', cliente: '', vendedor: '', desde: '', hasta: '' };
const POR_PAGINA = 20;
const COLUMNAS = 7;

interface Estado {
  consulta: string;
  datos: Pagina<FacturaPorCobrar> | null;
  error: string | null;
}

export default function Facturas() {
  const { usuario } = useSesion();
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

  //  cada vez que cambia la URL, se pide la lista al backend
  useEffect(() => {
    let vigente = true; // ignora respuestas viejas si se busca otra vez rápido
    const q = new URLSearchParams(consulta);
    q.set('porPagina', String(POR_PAGINA));
    if (!q.get('pagina')) q.set('pagina', '1');

    api<Pagina<FacturaPorCobrar>>(`/facturas-por-cobrar?${q}`)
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

  // el backend entrega el archivo original aqui solo se guarda con su nombre
  async function descargar(f: FacturaPorCobrar) {
    try {
      const archivo = await apiArchivo(`/facturas-por-cobrar/${f.id}/descarga`);
      guardarArchivo(archivo, nombreArchivo(f.numeroFactura, archivo.type));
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
          <h1 className="font-display text-4xl font-bold">Facturas por cobrar</h1>
          <p className="text-muted-foreground">Busca por cualquiera de los filtros; todos son opcionales.</p>
        </div>
        {usuario?.rol !== 'CONSULTA' && (
          <Button asChild size="lg">
            <Link to="/subir">
              <Plus aria-hidden="true" />
              Subir factura
            </Link>
          </Button>
        )}
      </div>

      {/* ---- Filtros ---- */}
      <Card className="py-5">
        <CardContent className="px-5">
          <form onSubmit={buscar} className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 lg:grid-cols-6">
            <div className="grid gap-2">
              <Label htmlFor="f-numero">Número</Label>
              <Input id="f-numero" placeholder="000-001" value={borrador.numero} onChange={(e) => cambiar('numero', e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="f-cliente">Cliente</Label>
              <Input id="f-cliente" placeholder="Nombre" value={borrador.cliente} onChange={(e) => cambiar('cliente', e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="f-vendedor">Vendedor</Label>
              <Input id="f-vendedor" placeholder="Nombre" value={borrador.vendedor} onChange={(e) => cambiar('vendedor', e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="f-desde">Emitida desde</Label>
              <Input id="f-desde" type="date" value={borrador.desde} onChange={(e) => cambiar('desde', e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="f-hasta">Hasta</Label>
              <Input id="f-hasta" type="date" value={borrador.hasta} onChange={(e) => cambiar('hasta', e.target.value)} />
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
              <TableHead className="px-4">Número</TableHead>
              <TableHead>Cliente</TableHead>
              <TableHead>Vendedor</TableHead>
              <TableHead>Emisión</TableHead>
              <TableHead>Vence</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="w-12"><span className="sr-only">Acciones</span></TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {/* Filas "fantasma" mientras carga */}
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
              pagina?.datos.map((f) => (
                <TableRow key={f.id}>
                  <TableCell className="px-4 font-semibold tabular-nums">{f.numeroFactura}</TableCell>
                  <TableCell>{f.clienteNombre}</TableCell>
                  <TableCell className="text-muted-foreground">{f.vendedor}</TableCell>
                  <TableCell className="tabular-nums">{fecha(f.fechaEmision)}</TableCell>
                  <TableCell className="tabular-nums">{fecha(f.fechaVencimiento)}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{dinero(f.total, f.moneda)}</TableCell>
                  <TableCell className="pr-4 text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label={`Acciones de la factura ${f.numeroFactura}`}>
                          <MoreHorizontal aria-hidden="true" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem asChild>
                          <Link to={`/facturas/${f.id}`}>
                            <Eye aria-hidden="true" />
                            Ver documento
                          </Link>
                        </DropdownMenuItem>
                        {usuario?.rol !== 'CONSULTA' && (
                          <DropdownMenuItem onSelect={() => descargar(f)}>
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