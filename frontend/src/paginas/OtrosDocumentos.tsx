import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ChevronLeft, ChevronRight, Plus, Search, X } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { FilaDocumento } from '@/componentes/TablaDocumentos';
import { api, ErrorApi } from '@/api';
import { FECHA_INICIO, hoy } from '@/lib/documentos';
import { useSesion } from '@/sesion';
import type { Documento, Pagina, TipoDocumento } from '@/tipos';

// todo lo que NO es factura: ordenes de compra, actas, contratos, constancias...
const FILTROS = ['q', 'departamentoId', 'formato', 'tipo', 'desde', 'hasta'] as const;
type Filtro = (typeof FILTROS)[number];
type Borrador = Record<Filtro, string>;

const VACIO: Borrador = { q: '', departamentoId: '', formato: '', tipo: '', desde: '', hasta: '' };
const TODOS = 'todos';
const POR_PAGINA = 20;
const COLUMNAS = 7;

const FORMATOS = [
  { valor: 'pdf', texto: 'PDF' },
  { valor: 'imagen', texto: 'Imagen' },
  { valor: 'excel', texto: 'Excel' },
];

interface Estado {
  consulta: string;
  datos: Pagina<Documento> | null;
  error: string | null;
}

/** selector con la opcion "Todos" (Radix no acepta un valor vacio) */
function Opciones({ id, valor, alCambiar, todos, opciones }: {
  id: string;
  valor: string;
  alCambiar: (v: string) => void;
  todos: string;
  opciones: { valor: string; texto: string }[];
}) {
  return (
    <Select value={valor || TODOS} onValueChange={(v) => alCambiar(v === TODOS ? '' : v)}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={TODOS}>{todos}</SelectItem>
        {opciones.map((o) => (
          <SelectItem key={o.valor} value={o.valor}>{o.texto}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export default function OtrosDocumentos() {
  const { departamentos } = useSesion();
  const puedeSubir = departamentos.some((d) => d.puedeSubir);
  const [params, setParams] = useSearchParams();
  const [borrador, setBorrador] = useState<Borrador>(() => {
    const inicial = { ...VACIO };
    for (const f of FILTROS) inicial[f] = params.get(f) ?? '';
    return inicial;
  });
  const [estado, setEstado] = useState<Estado | null>(null);
  const [tipos, setTipos] = useState<TipoDocumento[]>([]);

  const consulta = params.toString();
  const cargando = estado?.consulta !== consulta;

  useEffect(() => {
    api<TipoDocumento[]>('/tipos-documento')
      .then((t) => setTipos(t.filter((x) => x.activo && x.codigo !== 'FAC')))
      .catch(() => setTipos([]));
  }, []);

  useEffect(() => {
    let vigente = true;
    const q = new URLSearchParams(consulta);
    q.set('excluirTipo', 'FAC'); // las facturas tienen su propia seccion
    q.set('porPagina', String(POR_PAGINA));
    if (!q.get('pagina')) q.set('pagina', '1');

    api<Pagina<Documento>>(`/documentos/buscar?${q}`)
      .then((datos) => vigente && setEstado({ consulta, datos, error: null }))
      .catch((e: unknown) => {
        const mensaje = e instanceof ErrorApi ? e.message : 'No se pudo buscar.';
        if (vigente) setEstado({ consulta, datos: null, error: mensaje });
      });
    return () => {
      vigente = false;
    };
  }, [consulta]);

  const cambiar = (f: Filtro, valor: string) => setBorrador((b) => ({ ...b, [f]: valor }));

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
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-bold">Otros documentos</h1>
          <p className="text-muted-foreground">
            Órdenes de compra, actas, contratos, constancias… todo lo que no es factura, en tus departamentos.
          </p>
        </div>
        {puedeSubir && (
          <Button asChild size="lg">
            <Link to="/subir?tipo=OTR">
              <Plus aria-hidden="true" />
              Subir documento
            </Link>
          </Button>
        )}
      </div>

      <Card className="py-5">
        <CardContent className="px-5">
          <form onSubmit={buscar} className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor="b-q">Número, RTN, nombre o nombre del archivo</Label>
              <Input id="b-q" value={borrador.q} onChange={(e) => cambiar('q', e.target.value)} minLength={2} maxLength={100} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="b-departamento">Departamento</Label>
              <Opciones
                id="b-departamento"
                valor={borrador.departamentoId}
                alCambiar={(v) => cambiar('departamentoId', v)}
                todos="Todos los míos"
                opciones={departamentos.map((d) => ({ valor: d.id, texto: d.nombre }))}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="b-tipo">Tipo de documento</Label>
              <Opciones
                id="b-tipo"
                valor={borrador.tipo}
                alCambiar={(v) => cambiar('tipo', v)}
                todos="Todos"
                opciones={tipos.map((t) => ({ valor: t.codigo, texto: t.nombre }))}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="b-formato">Formato</Label>
              <Opciones id="b-formato" valor={borrador.formato} alCambiar={(v) => cambiar('formato', v)} todos="Todos" opciones={FORMATOS} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="b-desde">Subidos desde</Label>
              <Input id="b-desde" type="date" min={FECHA_INICIO} max={borrador.hasta || hoy()} value={borrador.desde} onChange={(e) => cambiar('desde', e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="b-hasta">Hasta</Label>
              <Input id="b-hasta" type="date" min={borrador.desde || FECHA_INICIO} max={hoy()} value={borrador.hasta} onChange={(e) => cambiar('hasta', e.target.value)} />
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

      <Card className="gap-0 overflow-hidden py-0">
        <Table>
          <TableHeader className="bg-muted/60">
            <TableRow>
              <TableHead className="px-4">Archivo</TableHead>
              <TableHead>Número</TableHead>
              <TableHead>Cliente / proveedor</TableHead>
              <TableHead>Fecha</TableHead>
              <TableHead>Ubicación</TableHead>
              <TableHead>Lectura</TableHead>
              <TableHead className="w-12"><span className="sr-only">Acciones</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {cargando &&
              Array.from({ length: 5 }, (_, i) => (
                <TableRow key={`carga-${i}`}>
                  <TableCell colSpan={COLUMNAS} className="px-4"><Skeleton className="h-6 w-full" /></TableCell>
                </TableRow>
              ))}
            {!cargando && pagina?.datos.length === 0 && (
              <TableRow>
                <TableCell colSpan={COLUMNAS} className="py-12 text-center text-muted-foreground">
                  No hay documentos con esos filtros.
                </TableCell>
              </TableRow>
            )}
            {!cargando && pagina?.datos.map((d) => <FilaDocumento key={d.id} d={d} mostrarUbicacion />)}
          </TableBody>
        </Table>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-sm text-muted-foreground">
          <span>{pagina ? `Mostrando ${desde}–${hasta} de ${pagina.total} documentos` : ' '}</span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={!pagina || pagina.pagina <= 1 || cargando} onClick={() => pagina && irAPagina(pagina.pagina - 1)}>
              <ChevronLeft aria-hidden="true" />
              Anterior
            </Button>
            <span className="px-2 tabular-nums">
              {pagina && pagina.totalPaginas > 0 ? `Página ${pagina.pagina} de ${pagina.totalPaginas}` : ''}
            </span>
            <Button variant="outline" size="sm" disabled={!pagina || pagina.pagina >= pagina.totalPaginas || cargando} onClick={() => pagina && irAPagina(pagina.pagina + 1)}>
              Siguiente
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}