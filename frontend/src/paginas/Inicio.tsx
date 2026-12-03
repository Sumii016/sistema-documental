import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Clock,
  Files,
  FolderOpen,
  Search,
  ShieldCheck,
  Upload,
  Users,
  type LucideIcon,
} from 'lucide-react';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

import EstadoLectura from '@/componentes/EstadoLectura';
import { MosaicoArchivo } from '@/componentes/TablaDocumentos';
import { api, ErrorApi } from '@/api';
import { useSesion } from '@/sesion';
import type { Documento } from '@/tipos';

// GET /documentos/resumen
// El panel con números y la gráfica es solo para ADMIN; los demás ven la bienvenida y sus documentos recientes.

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
  /** solo ADMIN: personas con cuenta (los desactivados no pueden entrar) */
  usuarios: { activos: number; total: number } | null;
}

const numero = (n: number) => n.toLocaleString('es-HN');

function diaCorto(fecha: string): string {
  return new Date(`${fecha}T12:00:00Z`).toLocaleDateString(
    'es-HN',
    {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    },
  );
}

// ------------------------------------------------------------
// TARJETAS ESTADÍSTICAS
// ------------------------------------------------------------

function Indicador({
  titulo,
  valor,
  icono: Icono,
  color,
  pie,
  destacado = false,
}: {
  titulo: string;
  valor: number;
  icono: LucideIcon;
  color: string;
  pie?: ReactNode;
  destacado?: boolean;
}) {
  return (
    <Card
      className={`vidrio-hover relative overflow-hidden border-white/80 py-0 ${
        destacado
          ? 'bg-gradient-to-br from-marca-oscuro to-marca text-white even:from-marca even:to-marca-oscuro'
          : 'bg-white/75'
      }`}
    >
      <CardContent className="relative flex flex-col gap-5 p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <p
            className={`text-sm font-medium ${
              destacado ? 'text-white/75' : 'text-muted-foreground'
            }`}
          >
            {titulo}
          </p>

          <span
            className={`grid size-11 place-items-center rounded-xl ${
              destacado
                ? 'border border-white/20 bg-white/15 text-white'
                : color
            }`}
          >
            <Icono className="size-5" aria-hidden="true" />
          </span>
        </div>

        <div>
          <p className="font-display text-4xl font-bold tracking-tight tabular-nums">
            {numero(valor)}
          </p>

          {pie && (
            <div
              className={`mt-2 text-xs ${
                destacado ? 'text-white/75' : 'text-muted-foreground'
              }`}
            >
              {pie}
            </div>
          )}
        </div>

        {destacado && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-12 -right-8 size-36 rounded-full border-[18px] border-white/10"
          />
        )}
      </CardContent>
    </Card>
  );
}

// ------------------------------------------------------------
// GRÁFICA DE ACTIVIDAD
// ------------------------------------------------------------

function GraficaPorDia({
  datos,
}: {
  datos: Resumen['porDia'];
}) {
  const maximo = Math.max(
    1,
    ...datos.map((d) => d.cantidad),
  );

  const total = datos.reduce(
    (suma, d) => suma + d.cantidad,
    0,
  );

  return (
    <div className="w-full">
      <div className="mb-5 flex items-center justify-between">
        <div>
          <p className="text-3xl font-bold tabular-nums text-marca-oscuro">
            {numero(total)}
          </p>
          <p className="text-xs text-muted-foreground">
            Documentos registrados
          </p>
        </div>

        <span className="flex items-center gap-2 rounded-full bg-marca-50 px-3 py-1.5 text-xs font-medium text-marca-800">
          <Activity className="size-3.5" />
          Últimos 30 días
        </span>
      </div>

      <div
        role="img"
        aria-label={`${total} documentos subidos en los últimos 30 días. El día con más tuvo ${maximo}.`}
        className="flex h-48 items-end gap-[3px] sm:gap-1.5"
      >
        {datos.map((d) => (
          <div
            key={d.fecha}
            className="group relative flex h-full flex-1 items-end"
          >
            <div
              className={`w-full rounded-t-md transition-all duration-300 ${
                d.cantidad > 0
                  ? 'bg-gradient-to-t from-marca-oscuro via-marca to-marca-acento group-hover:brightness-110'
                  : 'bg-slate-100'
              }`}
              style={{
                height:
                  d.cantidad > 0
                    ? `${Math.max(4, (d.cantidad / maximo) * 100)}%`
                    : '3px',
              }}
            />

            <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 hidden -translate-x-1/2 whitespace-nowrap rounded-lg bg-marca-oscuro px-3 py-2 text-xs text-white shadow-xl group-hover:block">
              {diaCorto(d.fecha)}: <strong>{d.cantidad}</strong>
            </span>
          </div>
        ))}
      </div>

      <div className="mt-3 flex justify-between text-xs text-muted-foreground">
        <span>{datos[0] ? diaCorto(datos[0].fecha) : ''}</span>
        <span>
          {datos.length
            ? diaCorto(datos[Math.floor(datos.length / 2)]!.fecha)
            : ''}
        </span>
        <span>Hoy</span>
      </div>
    </div>
  );
}

// ------------------------------------------------------------
// ESTADO DE CARGA
// ------------------------------------------------------------

function Cargando({ esAdmin }: { esAdmin: boolean }) {
  if (!esAdmin) return <Skeleton className="h-[320px] rounded-2xl" />;
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton
            key={i}
            className="h-[155px] rounded-2xl"
          />
        ))}
      </div>
      <Skeleton className="h-[340px] rounded-2xl" />
    </div>
  );
}

// ============================================================
// DASHBOARD PRINCIPAL
// ============================================================

export default function Inicio() {
  const { usuario, departamentos } = useSesion();

  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;

    api<Resumen>('/documentos/resumen')
      .then((r) => vigente && setResumen(r))
      .catch((e: unknown) =>
        vigente &&
        setError(
          e instanceof ErrorApi
            ? e.message
            : 'No se pudo cargar el resumen.',
        ),
      );

    return () => {
      vigente = false;
    };
  }, []);

  const primerNombre = usuario?.nombre.split(' ')[0] ?? '';
  // el panel con números y la gráfica es solo para ADMIN
  const esAdmin = usuario?.rol === 'ADMIN';

  const puedeSubir = departamentos.some(
    (d) => d.puedeSubir,
  );

  return (
        <div className="sgd-inicio flex flex-col gap-7">

      {/* ENCABEZADO */}

        <section className="sgd-banner-cristal relative overflow-hidden rounded-2xl p-6 text-white sm:p-8">

        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-20 size-64 rounded-full border-[35px] border-white/10"
        />

        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-36 right-32 size-72 rounded-full bg-marca-300/10 blur-3xl"
        />

        <div className="relative z-10 flex flex-wrap items-center justify-between gap-6">

          <div className="max-w-xl">
            <div className="mb-3 flex items-center gap-2 text-sm font-medium text-marca-100">
              <ShieldCheck className="size-4" />
              Sistema de Gestión Documental
            </div>

            <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
              Hola, {primerNombre}
            </h1>

            <p className="mt-2 text-sm leading-relaxed text-white/75 sm:text-base">
              {esAdmin
                ? 'Aquí tienes el resumen general de todos los departamentos.'
                : `Busca o sube los documentos de ${
                    departamentos.length === 1
                      ? 'tu departamento'
                      : 'tus departamentos'
                  }.`}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              asChild
              variant="outline"
              className="border-white/30 bg-white/10 text-white backdrop-blur-md hover:bg-white/20 hover:text-white"
            >
              <Link to="/buscar">
                <Search className="size-4" />
                Buscar
              </Link>
            </Button>

            {puedeSubir && (
              <Button
                asChild
                className="border-0 bg-white text-marca-oscuro shadow-lg hover:bg-marca-50"
              >
                <Link to="/subir">
                  <Upload className="size-4" />
                  Subir documento
                </Link>
              </Button>
            )}
          </div>

        </div>
      </section>

      {/* ERRORES */}

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {!resumen && !error && <Cargando esAdmin={esAdmin} />}

      {resumen && (
        <>

          {/* INDICADORES Y GRÁFICA: solo ADMIN */}

          {esAdmin && (
          <>
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-bold">
                  Resumen general
                </h2>
                <p className="text-sm text-muted-foreground">
                  Usuarios y lectura automática de documentos
                </p>
              </div>

              <span className="rounded-full border border-marca-100 bg-marca-50 px-3 py-1 text-xs font-semibold text-marca-800">
                Actualizado
              </span>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">

              <Indicador
                titulo="Usuarios registrados"
                valor={resumen.usuarios?.activos ?? 0}
                icono={Users}
                color="bg-marca-50 text-marca-600"
                pie={
                  resumen.usuarios && resumen.usuarios.total > resumen.usuarios.activos
                    ? `Activos, de ${numero(resumen.usuarios.total)} registrados (${numero(resumen.usuarios.total - resumen.usuarios.activos)} desactivados)`
                    : 'Todos están activos'
                }
              />

              <Indicador
                titulo="Esperando lectura"
                valor={resumen.porLeer}
                icono={Clock}
                color="bg-marca-50 text-marca-600"
                pie="Documentos pendientes de lectura"
              />

              <Indicador
                titulo="Con error de lectura"
                valor={resumen.conError}
                icono={AlertTriangle}
                color={
                  resumen.conError > 0
                    ? 'bg-amber-50 text-amber-700'
                    : 'bg-emerald-50 text-emerald-700'
                }
                pie={
                  resumen.conError > 0
                    ? 'Revisa los datos manualmente'
                    : 'Todo está en orden'
                }
              />

            </div>
          </section>

          {/* GRÁFICA */}

          <Card className="overflow-hidden border-white/80 bg-white/75 py-0">
            <CardHeader className="border-b border-slate-100 px-5 py-5 sm:px-6">
              <div className="flex items-center gap-3">
                <span className="grid size-10 place-items-center rounded-xl bg-marca-100 text-marca-800">
                  <Activity className="size-5" />
                </span>

                <div className="grid gap-1">
                  <CardTitle className="text-base">
                    Actividad documental
                  </CardTitle>
                  <CardDescription>
                    Evolución de documentos registrados
                  </CardDescription>
                </div>
              </div>
            </CardHeader>

            <CardContent className="p-5 sm:p-6">
              <GraficaPorDia datos={resumen.porDia} />
            </CardContent>
          </Card>
          </>
          )}

          {/* DOCUMENTOS RECIENTES */}

          <Card className="overflow-hidden border-white/80 bg-white/75 py-0">

            <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-slate-100 px-5 py-5 sm:px-6">

              <div className="flex items-center gap-3">
                <span className="grid size-10 place-items-center rounded-xl bg-marca-100 text-marca-800">
                  <FolderOpen className="size-5" />
                </span>

                <div className="grid gap-1">
                  <CardTitle className="text-base">
                    Documentos recientes
                  </CardTitle>

                  <CardDescription>
                    Los últimos 5 documentos de tus departamentos
                  </CardDescription>
                </div>
              </div>

              <Button asChild variant="outline" size="sm">
                <Link to="/buscar">
                  Ver todos
                  <ArrowRight className="size-4" />
                </Link>
              </Button>

            </CardHeader>

            {resumen.recientes.length === 0 ? (

              <div className="flex flex-col items-center gap-3 px-5 py-14 text-center">
                <span className="grid size-14 place-items-center rounded-2xl bg-marca-50 text-marca-800">
                  <Files className="size-7" />
                </span>

                <div>
                  <p className="font-semibold">
                    Todavía no hay documentos
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Los documentos que subas aparecerán aquí.
                  </p>
                </div>
              </div>

            ) : (

              <ul className="divide-y divide-slate-100">
                {resumen.recientes.map((d) => (
                  <li key={d.id}>
                    <Link
                      to={`/documentos/${d.id}`}
                      className="group flex items-center gap-3 px-5 py-4 transition-colors hover:bg-marca-50/70 sm:px-6"
                    >
                      <MosaicoArchivo mime={d.mimeType} />

                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold text-slate-800 transition-colors group-hover:text-marca-800">
                          {d.numeroDocumento ?? d.nombreOriginal}
                        </span>

                        <span className="mt-1 block truncate text-xs text-muted-foreground">
                          {d.tipo} · {d.departamento}
                          {d.carpeta ? ` › ${d.carpeta}` : ''}
                        </span>
                      </span>

                      <span className="hidden sm:block">
                        <EstadoLectura estado={d.estadoLectura} />
                      </span>

                      <span className="w-16 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
                        {new Date(d.subidoEn).toLocaleDateString(
                          'es-HN',
                          {
                            day: 'numeric',
                            month: 'short',
                          },
                        )}
                      </span>

                      <ArrowRight className="hidden size-4 text-marca-700 opacity-0 transition-all group-hover:translate-x-1 group-hover:opacity-100 sm:block" />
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