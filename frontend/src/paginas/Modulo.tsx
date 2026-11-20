import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router';
import { Plus, Search, X } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody } from '@/components/ui/table';
import {
  columnasDocumentos, EncabezadoDocumentos, FilaDocumento, FilasCargando, FilaVacia, Paginacion,
} from '@/componentes/TablaDocumentos';
import { api, ErrorApi } from '@/api';
import { FECHA_INICIO, hoy } from '@/lib/documentos';
import { arbolActivo, iconoDeModulo, pedirArbol, rutaModulo, type Arbol, type Submodulo } from '@/lib/modulos';
import { cn } from '@/lib/utils';
import { useSesion } from '@/sesion';
import type { Documento, Pagina } from '@/tipos';

// Página de un MÓDULO o de un tipo SUELTO:
//   /modulo/3          -> todos los documentos del módulo (todos sus submódulos)
//   /modulo/3?sub=FPR  -> solo ese submódulo
//   /modulos/CON       -> un tipo sin módulo (Contrato, Otro)
// Siempre solo de MIS departamentos (lo decide el backend).

const FILTROS = ['q', 'departamentoId', 'desde', 'hasta'] as const;
type Filtro = (typeof FILTROS)[number];
type Borrador = Record<Filtro, string>;

const VACIO: Borrador = { q: '', departamentoId: '', desde: '', hasta: '' };
const TODOS = 'todos';
const POR_PAGINA = 20;
const COLUMNAS = columnasDocumentos(true);

interface Estado {
  clave: string;
  datos: Pagina<Documento> | null;
  error: string | null;
}

// Al pasar de un módulo a otro, key hace que la página empiece de cero (sin los filtros del anterior)
export default function Modulo() {
  const { id = '', codigo = '' } = useParams();
  return <VistaModulo key={`${id}:${codigo}`} moduloId={id ? Number(id) : null} codigo={codigo} />;
}

/** Pestañas: "Todos" + un botón por submódulo */
function Pestanas({ tipos, actual, alElegir }: { tipos: Submodulo[]; actual: string; alElegir: (c: string) => void }) {
  const opciones = [{ codigo: '', nombre: 'Todos' }, ...tipos];
  return (
    <div role="tablist" aria-label="Submódulos" className="flex w-fit max-w-full flex-wrap gap-1 rounded-xl border bg-white p-1">
      {opciones.map((t) => (
        <button
          key={t.codigo || 'todos'}
          type="button"
          role="tab"
          aria-selected={actual === t.codigo}
          onClick={() => alElegir(t.codigo)}
          className={cn(
            'rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors',
            actual === t.codigo
              ? 'bg-primary text-primary-foreground shadow-sm'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground',
          )}
        >
          {t.nombre}
        </button>
      ))}
    </div>
  );
}

function VistaModulo({ moduloId, codigo }: { moduloId: number | null; codigo: string }) {
  const { departamentos } = useSesion();
  const [params, setParams] = useSearchParams();
  const [arbol, setArbol] = useState<Arbol | null>(null);
  const [borrador, setBorrador] = useState<Borrador>(() => {
    const inicial = { ...VACIO };
    for (const f of FILTROS) inicial[f] = params.get(f) ?? '';
    return inicial;
  });
  const [estado, setEstado] = useState<Estado | null>(null);
  const [version, setVersion] = useState(0); // sube al mover un documento

  useEffect(() => {
    let vigente = true;
    pedirArbol()
      .then((a) => vigente && setArbol(arbolActivo(a)))
      .catch(() => vigente && setArbol({ modulos: [], sueltos: [] }));
    return () => {
      vigente = false;
    };
  }, []);

  // ¿Qué se está viendo?
  const modulo = moduloId !== null ? (arbol?.modulos.find((m) => m.id === moduloId) ?? null) : null;
  const suelto = moduloId === null ? (arbol?.sueltos.find((t) => t.codigo === codigo) ?? null) : null;
  const subtipos = modulo?.tipos ?? [];
  const sub = subtipos.some((t) => t.codigo === params.get('sub')) ? params.get('sub')! : '';
  const existe = arbol === null ? null : Boolean(modulo ?? suelto);

  // La consulta al backend: los filtros de la URL + el módulo, el submódulo o el tipo suelto
  const consulta = params.toString();
  const clave = `${moduloId}:${codigo}:${consulta}:${version}`;
  const cargando = estado?.clave !== clave;

  useEffect(() => {
    if (existe !== true) return;
    let vigente = true;
    const q = new URLSearchParams(consulta);
    q.delete('sub'); // "sub" es solo de la página
    if (sub) q.set('tipo', sub);
    else if (moduloId !== null) q.set('modulo', String(moduloId));
    else q.set('tipo', codigo);
    q.set('porPagina', String(POR_PAGINA));
    if (!q.get('pagina')) q.set('pagina', '1');

    api<Pagina<Documento>>(`/documentos/buscar?${q}`)
      .then((datos) => vigente && setEstado({ clave, datos, error: null }))
      .catch((e: unknown) => {
        const mensaje = e instanceof ErrorApi ? e.message : 'No se pudo cargar la lista.';
        if (vigente) setEstado({ clave, datos: null, error: mensaje });
      });
    return () => {
      vigente = false;
    };
  }, [clave, consulta, existe, sub, moduloId, codigo]);

  const cambiar = (f: Filtro, valor: string) => setBorrador((b) => ({ ...b, [f]: valor }));

  /** Nuevos filtros. Se conserva el submódulo elegido; se vuelve a la página 1. */
  function aplicar(b: Borrador) {
    const q = new URLSearchParams();
    if (sub) q.set('sub', sub);
    for (const f of FILTROS) {
      const valor = b[f].trim();
      if (valor) q.set(f, valor);
    }
    setParams(q);
  }

  function buscar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    aplicar(borrador);
  }

  function limpiar() {
    setBorrador({ ...VACIO });
    aplicar(VACIO);
  }

  function elegirSub(c: string) {
    const q = new URLSearchParams(params);
    if (c) q.set('sub', c);
    else q.delete('sub');
    q.delete('pagina');
    setParams(q);
  }

  function irAPagina(n: number) {
    const q = new URLSearchParams(params);
    q.set('pagina', String(n));
    setParams(q);
  }

  // ---- Mientras carga el árbol, o si no existe ----
  if (existe === null) {
    return (
      <div className="flex flex-col gap-6">
        <Skeleton className="h-12 w-72" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }
  if (!existe) {
    // /modulos/FAC cuando FAC ya está dentro de un módulo (enlaces viejos): ir a su módulo
    const dueno = moduloId === null ? arbol?.modulos.find((m) => m.tipos.some((t) => t.codigo === codigo)) : undefined;
    if (dueno) return <Navigate to={rutaModulo(dueno.id, codigo)} replace />;
    return (
      <Alert>
        <AlertDescription>
          Este módulo no existe o está desactivado. <Link to="/" className="font-medium underline">Ir al inicio</Link>
        </AlertDescription>
      </Alert>
    );
  }

  const nombre = modulo?.nombre ?? suelto!.nombre;
  const Icono = iconoDeModulo(nombre);
  const nombreSub = subtipos.find((t) => t.codigo === sub)?.nombre;
  // Subir: con el submódulo elegido; si el módulo tiene uno solo, ese
  const tipoParaSubir = sub || (subtipos.length === 1 ? subtipos[0]!.codigo : '') || (suelto?.codigo ?? '');
  const subir = tipoParaSubir ? `/subir?tipo=${encodeURIComponent(tipoParaSubir)}` : '/subir';
  const puedeSubir = departamentos.some((d) => d.puedeSubir);
  const pagina = estado?.datos ?? null;
  const hayFiltros = FILTROS.some((f) => params.get(f));

  return (
    <div className="flex flex-col gap-6">
      {/* ---- Título ---- */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-3 font-display text-4xl font-bold">
            <span className="grid size-11 place-items-center rounded-xl bg-marca-suave text-marca-oscuro">
              <Icono className="size-6" aria-hidden="true" />
            </span>
            {nombre}
          </h1>
          <p className="mt-1 text-muted-foreground">
            {nombreSub ? `${nombreSub} · ` : ''}Solo ves los documentos de tus departamentos.
          </p>
        </div>
        {puedeSubir && (
          <Button asChild size="lg">
            <Link to={subir}>
              <Plus aria-hidden="true" />
              Subir {nombreSub ? nombreSub.toLowerCase() : 'documento'}
            </Link>
          </Button>
        )}
      </div>

      {/* ---- Submódulos ---- */}
        {subtipos.length > 0 && <Pestanas tipos={subtipos} actual={sub} alElegir={elegirSub} />}

      {/* ---- Filtros ---- */}
      <Card className="py-5">
        <CardContent className="px-5">
          <form onSubmit={buscar} className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="grid gap-2 lg:col-span-2">
              <Label htmlFor="m-q">Número, RTN o nombre</Label>
              <Input
                id="m-q"
                type="search"
                autoComplete="off"
                placeholder="Ej.: 4521 · 0801… · Taller…"
                value={borrador.q}
                onChange={(e) => cambiar('q', e.target.value)}
                maxLength={100}
              />
            </div>
            {departamentos.length > 1 && (
              <div className="grid gap-2">
                <Label htmlFor="m-departamento">Departamento</Label>
                <Select
                  value={borrador.departamentoId || TODOS}
                  onValueChange={(v) => cambiar('departamentoId', v === TODOS ? '' : v)}
                >
                  <SelectTrigger id="m-departamento" className="w-full">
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
              <Label htmlFor="m-desde">Subidos desde</Label>
              <Input id="m-desde" type="date" min={FECHA_INICIO} max={borrador.hasta || hoy()} value={borrador.desde} onChange={(e) => cambiar('desde', e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="m-hasta">Hasta</Label>
              <Input id="m-hasta" type="date" min={borrador.desde || FECHA_INICIO} max={hoy()} value={borrador.hasta} onChange={(e) => cambiar('hasta', e.target.value)} />
            </div>
            <div className="flex gap-2 lg:col-start-5">
              <Button type="submit" className="flex-1 bg-marca-oscuro hover:bg-black">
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
        <CardHeader className="gap-1 px-5 pb-4 pt-5">
          <CardTitle className="text-base">{nombreSub ?? 'Todos los documentos'}</CardTitle>
          <CardDescription>
            {cargando
              ? 'Cargando…'
              : pagina
                ? `${pagina.total} documento${pagina.total === 1 ? '' : 's'}${hayFiltros ? ' con estos filtros' : ''}`
                : ' '}
          </CardDescription>
        </CardHeader>
        <Table>
          <EncabezadoDocumentos mostrarUbicacion />
          <TableBody>
            {cargando && <FilasCargando columnas={COLUMNAS} />}
            {!cargando && pagina?.datos.length === 0 && (
              <FilaVacia
                columnas={COLUMNAS}
                titulo={hayFiltros ? 'No hay documentos con esos filtros' : `Todavía no hay documentos en ${nombreSub ?? nombre}`}
                detalle={hayFiltros ? 'Prueba con menos dígitos, otro nombre o un rango de fechas más amplio.' : undefined}
                accion={
                  hayFiltros ? (
                    <Button variant="outline" size="sm" onClick={limpiar}>
                      <X aria-hidden="true" />
                      Quitar filtros
                    </Button>
                  ) : puedeSubir ? (
                    <Button asChild size="sm">
                      <Link to={subir}>
                        <Plus aria-hidden="true" />
                        Subir documento
                      </Link>
                    </Button>
                  ) : null
                }
              />
            )}
            {!cargando &&
              pagina?.datos.map((d) => (
                <FilaDocumento key={d.id} d={d} mostrarUbicacion alCambiar={() => setVersion((v) => v + 1)} />
              ))}
          </TableBody>
        </Table>
        <Paginacion pagina={pagina} cargando={cargando} nombre="documentos" alCambiar={irAPagina} />
      </Card>
    </div>
  );
}