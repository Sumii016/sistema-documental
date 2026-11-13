import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { Loader2, Search, X } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody } from '@/components/ui/table';
import {
  columnasDocumentos, EncabezadoDocumentos, FilaDocumento, FilasCargando, FilaVacia, Paginacion,
} from '@/componentes/TablaDocumentos';
import { api, ErrorApi } from '@/api';
import { FECHA_INICIO, hoy } from '@/lib/documentos';
import { useSesion } from '@/sesion';
import type { Documento, Pagina, TipoDocumento } from '@/tipos';

const FILTROS = ['q', 'departamentoId', 'formato', 'tipo', 'desde', 'hasta'] as const;
type Filtro = (typeof FILTROS)[number];
type Borrador = Record<Filtro, string>;

const VACIO: Borrador = { q: '', departamentoId: '', formato: '', tipo: '', desde: '', hasta: '' };
const TODOS = 'todos';
const POR_PAGINA = 20;
const COLUMNAS = columnasDocumentos(true);
const ESPERA_MS = 350; // espera después de la última tecla antes de buscar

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

/** Selector con la opción "Todos" (Radix no acepta un valor vacío) */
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

/**
 * Los filtros como texto de URL. El texto de búsqueda solo cuenta si ya sirve:
 * 2+ letras, o 3+ dígitos (con 1-2 dígitos saldría casi todo).
 */
function aConsulta(b: Borrador): string {
  const q = new URLSearchParams();
  for (const f of FILTROS) {
    const valor = b[f].trim();
    if (!valor) continue;
    if (f === 'q') {
      const digitos = valor.replace(/[\s-]/g, '');
      const soloDigitos = /^\d+$/.test(digitos);
      if (soloDigitos ? digitos.length < 3 : valor.length < 2) continue;
    }
    q.set(f, valor);
  }
  return q.toString();
}

export default function Buscar() {
  const { departamentos } = useSesion();
  const [params, setParams] = useSearchParams();
  const [borrador, setBorrador] = useState<Borrador>(() => {
    const inicial = { ...VACIO };
    for (const f of FILTROS) inicial[f] = params.get(f) ?? '';
    return inicial;
  });
  const [estado, setEstado] = useState<Estado | null>(null);
  const [tipos, setTipos] = useState<TipoDocumento[]>([]);
  const [version, setVersion] = useState(0); // sube al mover un documento: se vuelve a pedir la página

  const consulta = params.toString();
  const clave = `${consulta}#${version}`;
  const cargando = estado?.consulta !== clave;

  useEffect(() => {
    api<TipoDocumento[]>('/tipos-documento')
      .then((t) => setTipos(t.filter((x) => x.activo)))
      .catch(() => setTipos([]));
  }, []);

  // ---- Búsqueda mientras escribes ----
  // Al cambiar cualquier filtro, espera un momento y actualiza la URL (eso dispara la búsqueda).
  // replace: true -> no llena el historial del navegador con cada letra.
  const deseada = aConsulta(borrador);
  useEffect(() => {
    const sinPagina = new URLSearchParams(consulta);
    sinPagina.delete('pagina');
    if (deseada === sinPagina.toString()) return; // ya está aplicada
    const t = setTimeout(() => setParams(new URLSearchParams(deseada), { replace: true }), ESPERA_MS);
    return () => clearTimeout(t);
  }, [deseada, consulta, setParams]);

  // ---- Pedir resultados cuando cambia la URL ----
  useEffect(() => {
    let vigente = true;
    const q = new URLSearchParams(consulta);
    q.set('porPagina', String(POR_PAGINA));
    if (!q.get('pagina')) q.set('pagina', '1');

    api<Pagina<Documento>>(`/documentos/buscar?${q}`)
      .then((datos) => vigente && setEstado({ consulta: clave, datos, error: null }))
      .catch((e: unknown) => {
        const mensaje = e instanceof ErrorApi ? e.message : 'No se pudo buscar.';
        if (vigente) setEstado({ consulta: clave, datos: null, error: mensaje });
      });
    return () => {
      vigente = false;
    };
  }, [clave, consulta]);

  const cambiar = (f: Filtro, valor: string) => setBorrador((b) => ({ ...b, [f]: valor }));

  // Enter o el botón: busca ya, sin esperar
  function buscar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setParams(new URLSearchParams(deseada));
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
  const hayFiltros = consulta.replace(/(^|&)pagina=\d+/, '') !== '';
  const escribiendo = deseada !== new URLSearchParams([...params].filter(([k]) => k !== 'pagina')).toString();

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-4xl font-bold">Buscar documentos</h1>
        <p className="text-muted-foreground">En todas las carpetas de tus departamentos.</p>
      </div>

      <Card className="py-5">
        <CardContent className="px-5">
          <form onSubmit={buscar} className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor="b-q">Número, RTN, nombre o nombre del archivo</Label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  id="b-q"
                  type="search"
                  autoComplete="off"
                  placeholder="Ej.: 4521 · 0801… · Taller…"
                  className="pl-9 pr-9"
                  value={borrador.q}
                  onChange={(e) => cambiar('q', e.target.value)}
                  maxLength={100}
                  aria-describedby="b-q-ayuda"
                />
                {(escribiendo || cargando) && (
                  <Loader2
                    className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground"
                    aria-label="Buscando"
                  />
                )}
              </div>
              <p id="b-q-ayuda" className="text-xs text-muted-foreground">
                Los resultados aparecen mientras escribes. Con los <strong>últimos 3 o 4 dígitos</strong> del número o
                del RTN es suficiente.
              </p>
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
        <CardHeader className="gap-1 px-5 pb-4 pt-5">
          <CardTitle className="text-base">Resultados</CardTitle>
          <CardDescription aria-live="polite">
            {cargando
              ? 'Buscando…'
              : pagina
                ? `${pagina.total} documento${pagina.total === 1 ? '' : 's'}${hayFiltros ? ' con estos filtros' : ' en total'}`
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
                titulo="No hay documentos con esos filtros"
                detalle="Prueba con menos dígitos, otro nombre o un rango de fechas más amplio."
                accion={
                  hayFiltros ? (
                    <Button variant="outline" size="sm" onClick={limpiar}>
                      <X aria-hidden="true" />
                      Quitar filtros
                    </Button>
                  ) : null
                }
              />
            )}
            {!cargando &&
              pagina?.datos.map((d) => (
                // al moverlo, se vuelve a pedir la misma página (cambia la ubicación)
                <FilaDocumento
                  key={d.id}
                  d={d}
                  mostrarUbicacion
                  alCambiar={() => setVersion((v) => v + 1)}
                />
              ))}
          </TableBody>
        </Table>

        <Paginacion pagina={pagina} cargando={cargando} nombre="documentos" alCambiar={irAPagina} />
      </Card>
    </div>
  );
}