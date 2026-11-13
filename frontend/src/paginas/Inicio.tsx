import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
  AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, Clock, FileText, Files, Search, Upload,
  type LucideIcon,
} from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import EstadoLectura from '@/componentes/EstadoLectura';
import { MosaicoArchivo } from '@/componentes/TablaDocumentos';
import { api, ErrorApi } from '@/api';
import { useSesion } from '@/sesion';
import type { Documento } from '@/tipos';

// GET /documentos/resumen (solo mis departamentos)
interface Resumen {
  total: number;
  facturas: number;
  esteMes: number;
  mesAnterior: number;
  porLeer: number;
  conError: number;
  porDia: { fecha: string; cantidad: number }[];
  porTipo: { tipo: string; cantidad: number }[];
  recientes: Documento[];
}

// ============================================================
// Piezas (fuera del componente: no se recrean en cada render)
// ============================================================

const numero = (n: number) => n.toLocaleString('es-HN');

function diaCorto(fecha: string): string {
  // "2026-11-09" -> "9 nov." (se arma a mediodía UTC para que no cambie de día por la zona horaria)
  return new Date(`${fecha}T12:00:00Z`).toLocaleDateString('es-HN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/** Tarjeta de un número (bloque Statistics / KPI). */
function Indicador({ titulo, valor, icono: Icono, color, pie }: {
  titulo: string;
  valor: number;
  icono: LucideIcon;
  color: string; // clases del cuadrito del ícono
  pie?: ReactNode;
}) {
  return (
    <Card className="gap-3 py-5">
      <CardContent className="flex flex-col gap-3 px-5">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-medium text-muted-foreground">{titulo}</p>
          <span className={`grid size-9 place-items-center rounded-lg ${color}`}>
            <Icono className="size-[18px]" aria-hidden="true" />
          </span>
        </div>
        <p className="font-display text-4xl font-bold tabular-nums">{numero(valor)}</p>
        {pie && <div className="text-xs text-muted-foreground">{pie}</div>}
      </CardContent>
    </Card>
  );
}

/** "+25 % vs. el mes pasado" en verde o rojo. */
function Tendencia({ actual, anterior }: { actual: number; anterior: number }) {
  if (anterior === 0) return <>{actual > 0 ? 'Primer mes con documentos' : 'Sin documentos aún'}</>;
  const cambio = Math.round(((actual - anterior) / anterior) * 100);
  const sube = cambio >= 0;
  const Flecha = sube ? ArrowUpRight : ArrowDownRight;
  return (
    <span className="flex items-center gap-1.5">
      <span
        className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-semibold ${
          sube ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
        }`}
      >
        <Flecha className="size-3" aria-hidden="true" />
        {sube ? '+' : ''}
        {cambio} %
      </span>
      vs. el mes pasado ({numero(anterior)})
    </span>
  );
}

/** Gráfica de barras sencilla, hecha con divs (no necesita librerías). */
function GraficaPorDia({ datos }: { datos: Resumen['porDia'] }) {
  const maximo = Math.max(1, ...datos.map((d) => d.cantidad));
  const total = datos.reduce((s, d) => s + d.cantidad, 0);
  return (
    <div>
      <div
        role="img"
        aria-label={`${total} documentos subidos en los últimos 30 días. El día con más tuvo ${maximo}.`}
        className="flex h-48 items-end gap-[3px] sm:gap-1"
      >
        {datos.map((d) => (
          <div key={d.fecha} className="group relative flex h-full flex-1 items-end">
            <div
              className={`w-full rounded-t-[3px] transition-colors ${
                d.cantidad > 0 ? 'bg-[#a3111c]/80 group-hover:bg-[#a3111c]' : 'bg-muted'
              }`}
              style={{ height: d.cantidad > 0 ? `${Math.max(4, (d.cantidad / maximo) * 100)}%` : '3px' }}
            />
            {/* Globo con el dato al pasar el mouse */}
            <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1.5 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-[#232323] px-2 py-1 text-xs text-white shadow group-hover:block">
              {diaCorto(d.fecha)}: <strong>{d.cantidad}</strong>
            </span>
          </div>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-xs text-muted-foreground">
        <span>{datos[0] ? diaCorto(datos[0].fecha) : ''}</span>
        <span>{datos.length ? diaCorto(datos[Math.floor(datos.length / 2)]!.fecha) : ''}</span>
        <span>Hoy</span>
      </div>
    </div>
  );
}

/** Lista de tipos con barra de avance (como "Progress" del bloque Table 01). */
function PorTipo({ datos, total }: { datos: Resumen['porTipo']; total: number }) {
  const COLORES = ['bg-[#a3111c]', 'bg-amber-500', 'bg-sky-500', 'bg-emerald-500', 'bg-violet-500', 'bg-teal-500'];
  if (datos.length === 0) return <p className="text-sm text-muted-foreground">Todavía no hay documentos.</p>;
  return (
    <ul className="flex flex-col gap-4">
      {datos.map((d, i) => {
        const porcentaje = total ? Math.round((d.cantidad / total) * 100) : 0;
        return (
          <li key={d.tipo} className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="truncate font-medium">{d.tipo}</span>
              <span className="shrink-0 tabular-nums text-muted-foreground">
                {numero(d.cantidad)} · {porcentaje} %
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div className={`h-full rounded-full ${COLORES[i % COLORES.length]}`} style={{ width: `${porcentaje}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Cargando() {
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[136px] rounded-xl" />)}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-[300px] rounded-xl lg:col-span-2" />
        <Skeleton className="h-[300px] rounded-xl" />
      </div>
    </div>
  );
}

// ============================================================
// Página
// ============================================================

export default function Inicio() {
  const { usuario, departamentos } = useSesion();
  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true; // ignora la respuesta si la persona ya salió de la página
    api<Resumen>('/documentos/resumen')
      .then((r) => vigente && setResumen(r))
      .catch((e: unknown) => vigente && setError(e instanceof ErrorApi ? e.message : 'No se pudo cargar el resumen.'));
    return () => {
      vigente = false;
    };
  }, []);

  const primerNombre = usuario?.nombre.split(' ')[0] ?? '';
  const puedeSubir = departamentos.some((d) => d.puedeSubir);

  return (
    <div className="flex flex-col gap-6">
      {/* ---- Saludo y accesos rápidos ---- */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-bold">Hola, {primerNombre}</h1>
          <p className="text-muted-foreground">
            {usuario?.rol === 'ADMIN'
              ? 'Resumen de todos los departamentos.'
              : `Resumen de ${departamentos.length === 1 ? 'tu departamento' : 'tus departamentos'}.`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link to="/buscar">
              <Search aria-hidden="true" />
              Buscar
            </Link>
          </Button>
          {puedeSubir && (
            <Button asChild>
              <Link to="/subir">
                <Upload aria-hidden="true" />
                Subir documento
              </Link>
            </Button>
          )}
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {!resumen && !error && <Cargando />}

      {resumen && (
        <>
          {/* ---- Indicadores ---- */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Indicador
              titulo="Subidos este mes"
              valor={resumen.esteMes}
              icono={Upload}
              color="bg-[#fbeaeb] text-[#a3111c]"
              pie={<Tendencia actual={resumen.esteMes} anterior={resumen.mesAnterior} />}
            />
            <Indicador
              titulo="Facturas"
              valor={resumen.facturas}
              icono={FileText}
              color="bg-amber-50 text-amber-700"
              pie={`De ${numero(resumen.total)} documentos en total`}
            />
            <Indicador
              titulo="Esperando lectura"
              valor={resumen.porLeer}
              icono={Clock}
              color="bg-sky-50 text-sky-700"
              pie="Se leen solos en unos segundos"
            />
            <Indicador
              titulo="Con error de lectura"
              valor={resumen.conError}
              icono={AlertTriangle}
              color={resumen.conError > 0 ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'}
              pie={resumen.conError > 0 ? 'Revísalos y llena los datos a mano' : 'Todo en orden'}
            />
          </div>

          {/* ---- Gráfica y tipos ---- */}
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="text-base">Documentos subidos</CardTitle>
                <CardDescription>Últimos 30 días</CardDescription>
              </CardHeader>
              <CardContent>
                <GraficaPorDia datos={resumen.porDia} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Por tipo de documento</CardTitle>
                <CardDescription>Del total de {numero(resumen.total)}</CardDescription>
              </CardHeader>
              <CardContent>
                <PorTipo datos={resumen.porTipo} total={resumen.total} />
              </CardContent>
            </Card>
          </div>

          {/* ---- Recientes ---- */}
          <Card className="gap-0 overflow-hidden py-0">
            <CardHeader className="flex flex-row items-center justify-between gap-3 border-b px-5 pb-4 pt-5">
              <div className="grid gap-1">
                <CardTitle className="text-base">Subidos recientemente</CardTitle>
                <CardDescription>Los últimos 5 de tus departamentos</CardDescription>
              </div>
              <Button asChild variant="ghost" size="sm">
                <Link to="/buscar">
                  Ver todos
                  <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
            </CardHeader>

            {resumen.recientes.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-5 py-12 text-center">
                <span className="grid size-12 place-items-center rounded-full bg-muted text-muted-foreground">
                  <Files className="size-5" aria-hidden="true" />
                </span>
                <p className="font-semibold">Todavía no hay documentos</p>
              </div>
            ) : (
              <ul className="flex flex-col divide-y">
                {resumen.recientes.map((d) => (
                  <li key={d.id}>
                    <Link
                      to={`/documentos/${d.id}`}
                      className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-muted/50"
                    >
                      <MosaicoArchivo mime={d.mimeType} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{d.numeroDocumento ?? d.nombreOriginal}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {d.tipo} · {d.departamento}
                          {d.carpeta ? ` › ${d.carpeta}` : ''}
                        </span>
                      </span>
                      <span className="hidden sm:block">
                        <EstadoLectura estado={d.estadoLectura} />
                      </span>
                      <span className="w-16 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
                        {new Date(d.subidoEn).toLocaleDateString('es-HN', { day: 'numeric', month: 'short' })}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </div>
  );
}