import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
  ChevronLeft, ChevronRight, Download, Eye, FileImage, FileSpreadsheet, FileText, FolderInput, MoreVertical, Trash2,
  type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import EstadoAprobacion from '@/componentes/EstadoAprobacion';
import EstadoLectura from '@/componentes/EstadoLectura';
import ExploradorCarpetas from '@/componentes/ExploradorCarpetas';
import { api, apiArchivo, ErrorApi, guardarArchivo } from '@/api';
import { esExcel } from '@/lib/documentos';
import { fecha } from '@/lib/formato';
import { useSesion } from '@/sesion';
import type { Documento, Pagina } from '@/tipos';

// ============================================================
// Piezas compartidas por las tablas de documentos
// (Facturas, Otros documentos, Buscar y Departamento)
// ============================================================

/** Ícono del formato, solo (se usa en otras pantallas, como el detalle). */
export function IconoArchivo({ mime }: { mime: string }) {
  if (esExcel(mime)) return <FileSpreadsheet className="size-5 shrink-0 text-emerald-700" aria-hidden="true" />;
  if (mime.startsWith('image/')) return <FileImage className="size-5 shrink-0 text-sky-700" aria-hidden="true" />;
  return <FileText className="size-5 shrink-0 text-primary" aria-hidden="true" />;
}

/** Ícono del formato dentro de un cuadrito de color (estilo del bloque Table 01). */
export function MosaicoArchivo({ mime }: { mime: string }) {
  let Icono: LucideIcon = FileText;
  let color = 'bg-marca-50 text-marca-800';

  if (esExcel(mime)) {
    Icono = FileSpreadsheet;
    color = 'bg-emerald-50 text-emerald-700'; // Excel: verde de Excel
  } else if (mime.startsWith('image/')) {
    Icono = FileImage;
    color = 'bg-sky-50 text-sky-700';
  }

  return (
    <span className={`grid size-10 shrink-0 place-items-center rounded-xl border border-white/80 shadow-sm ${color}`}>
      <Icono className="size-[19px]" aria-hidden="true" />
    </span>
  );
}

// Colores suaves para el círculo con iniciales. El mismo nombre siempre da el mismo color.
const COLORES = [
  'bg-marca-100 text-marca-800',
  'bg-marca-100 text-marca-800',
  'bg-cyan-100 text-cyan-800',
  'bg-slate-100 text-slate-700',
  'bg-violet-100 text-violet-800',
  'bg-amber-100 text-amber-800',
];

function iniciales(nombre: string): string {
  return nombre
    .replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ ]/g, ' ')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}

function colorDe(nombre: string): string {
  let suma = 0;
  for (const c of nombre) suma = (suma + c.charCodeAt(0)) % 997;
  return COLORES[suma % COLORES.length]!;
}

/** Cliente o proveedor: círculo con iniciales, nombre y RTN debajo (como "Manager" del bloque). */
export function Tercero({ nombre, rtn }: { nombre?: string | null; rtn?: string | null }) {
  if (!nombre && !rtn) return <span className="text-muted-foreground">—</span>;
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span
        aria-hidden="true"
        className={`grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold ${colorDe(nombre ?? rtn ?? '')}`}
      >
        {iniciales(nombre ?? '') || '#'}
      </span>
      <div className="min-w-0">
        <div className="truncate font-medium text-foreground">{nombre ?? 'Sin nombre'}</div>
        {rtn && <div className="text-xs tabular-nums text-muted-foreground">RTN {rtn}</div>}
      </div>
    </div>
  );
}

/** Filas grises mientras carga. */
export function FilasCargando({ columnas, filas = 5 }: { columnas: number; filas?: number }) {
  return (
    <>
      {Array.from({ length: filas }, (_, i) => (
        <TableRow key={`carga-${i}`} className="hover:bg-transparent">
          <TableCell colSpan={columnas} className="px-5 py-3">
            <div className="flex items-center gap-3">
              <Skeleton className="size-9 rounded-lg" />
              <div className="flex flex-1 flex-col gap-1.5">
                <Skeleton className="h-3.5 w-1/3" />
                <Skeleton className="h-3 w-1/5" />
              </div>
            </div>
          </TableCell>
        </TableRow>
      ))}
    </>
  );
}

/** Mensaje cuando no hay resultados, con ícono y una acción opcional. */
export function FilaVacia({ columnas, titulo, detalle, accion }: {
  columnas: number;
  titulo: string;
  detalle?: string;
  accion?: ReactNode;
}) {
  return (
    <TableRow className="hover:bg-transparent">
      <TableCell colSpan={columnas} className="py-14">
        <div className="flex flex-col items-center gap-2 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-muted text-muted-foreground">
            <FileText className="size-5" aria-hidden="true" />
          </span>
          <p className="font-semibold text-foreground">{titulo}</p>
          {detalle && <p className="max-w-sm text-sm text-muted-foreground">{detalle}</p>}
          {accion && <div className="mt-2">{accion}</div>}
        </div>
      </TableCell>
    </TableRow>
  );
}

/** Pie de la tabla: "Mostrando 1–20 de 57" y botones Anterior / Siguiente. */
export function Paginacion<T>({ pagina, cargando, nombre, alCambiar }: {
  pagina: Pagina<T> | null;
  cargando: boolean;
  nombre: string; // "facturas", "documentos"…
  alCambiar: (n: number) => void;
}) {
  const desde = pagina && pagina.total > 0 ? (pagina.pagina - 1) * pagina.porPagina + 1 : 0;
  const hasta = pagina ? desde + pagina.datos.length - 1 : 0;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-marca-100/70 bg-white/50 px-5 py-4 text-sm text-muted-foreground">
      <span>{pagina && pagina.total > 0 ? `Mostrando ${desde}–${hasta} de ${pagina.total} ${nombre}` : ' '}</span>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={!pagina || pagina.pagina <= 1 || cargando}
          onClick={() => pagina && alCambiar(pagina.pagina - 1)}
        >
          <ChevronLeft aria-hidden="true" />
          <span className="hidden sm:inline">Anterior</span>
        </Button>
        <span className="px-1 tabular-nums">
          {pagina && pagina.totalPaginas > 0 ? `${pagina.pagina} / ${pagina.totalPaginas}` : ''}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={!pagina || pagina.pagina >= pagina.totalPaginas || cargando}
          onClick={() => pagina && alCambiar(pagina.pagina + 1)}
        >
          <span className="hidden sm:inline">Siguiente</span>
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

/** Menú ⋮ de acciones de un documento. Los botones dependen de MIS permisos en SU departamento. */
export function AccionesDocumento({ d, alEliminar, alCambiar }: {
  d: Documento;
  alEliminar?: (d: Documento) => void;
  /** se llama después de mover el documento (para recargar la lista) */
  alCambiar?: () => void;
}) {
  const { permisosEn } = useSesion();
  const permisos = permisosEn(d.departamentoId);
  // en "Datos históricos" no se mueve nada
  const puedeMover = Boolean(permisos?.esJefe || permisos?.puedeSubir) && !permisos?.esHistorico;
  const [moviendo, setMoviendo] = useState(false); // diálogo abierto
  const [guardando, setGuardando] = useState(false);

  async function mover(carpetaId: string, ruta: string) {
    setGuardando(true);
    try {
      await api(`/documentos/${d.id}/carpeta`, {
        method: 'PATCH',
        body: JSON.stringify({ carpetaId: carpetaId || null }), // null = raíz
      });
      toast.success(`Movido a ${ruta || 'la raíz del departamento'}.`);
      setMoviendo(false);
      alCambiar?.();
    } catch (err) {
      toast.error(err instanceof ErrorApi ? err.message : 'No se pudo mover el documento.');
    } finally {
      setGuardando(false);
    }
  }

  async function descargar() {
    try {
      guardarArchivo(await apiArchivo(`/documentos/${d.id}/descarga`), d.nombreOriginal);
    } catch {
      toast.error('No se pudo descargar el documento.');
    }
  }

  return (
    <>
    {/* modal={false}: asi el menu no bloquea los dialogos que se abren despues */}
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-8 text-muted-foreground"
          aria-label={`Acciones de ${d.numeroDocumento ?? d.nombreOriginal}`}
        >
          <MoreVertical aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild>
          <Link to={`/documentos/${d.id}`}>
            <Eye aria-hidden="true" />
            Ver documento
          </Link>
        </DropdownMenuItem>
        {permisos?.puedeDescargar && (
          <DropdownMenuItem onSelect={descargar}>
            <Download aria-hidden="true" />
            Descargar
          </DropdownMenuItem>
        )}
        {puedeMover && (
          <DropdownMenuItem onSelect={() => setMoviendo(true)}>
            <FolderInput aria-hidden="true" />
            Mover a carpeta…
          </DropdownMenuItem>
        )}
        {permisos?.esJefe && alEliminar && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => alEliminar(d)}>
              <Trash2 aria-hidden="true" />
              Mandar a la papelera
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>

    {puedeMover && (
      <ExploradorCarpetas
        abierto={moviendo}
        alCerrar={() => setMoviendo(false)}
        departamentoId={d.departamentoId}
        inicio={d.carpetaId ?? ''}
        deshabilitar={d.carpetaId ?? ''}
        ocupado={guardando}
        titulo="Mover a carpeta"
        descripcion={`"${d.numeroDocumento ?? d.nombreOriginal}" · solo dentro de ${d.departamento}.`}
        alElegir={(id, ruta) => void mover(id, ruta)}
      />
    )}
    </>
  );
}

/** Cuántas columnas tiene la tabla (para colSpan de "cargando" y "vacío"). */
export const columnasDocumentos = (mostrarUbicacion?: boolean) => (mostrarUbicacion ? 6 : 5);

const ENCABEZADO =
  'text-[11px] font-bold uppercase tracking-wider text-marca-900';

/**
 * Encabezado de la tabla de documentos. Va SIEMPRE junto con FilaDocumento:
 * las columnas que se ocultan en pantallas chicas son las mismas en los dos.
 */
export function EncabezadoDocumentos({ mostrarUbicacion }: { mostrarUbicacion?: boolean }) {
  return (
    <TableHeader className="sgd-table-header">
      <TableRow className="hover:bg-transparent">
        <TableHead className={`px-5 ${ENCABEZADO}`}>Documento</TableHead>
        <TableHead className={ENCABEZADO}>Persona o empresa</TableHead>
        <TableHead className={`hidden md:table-cell ${ENCABEZADO}`}>Fecha</TableHead>
        {mostrarUbicacion && <TableHead className={`hidden lg:table-cell ${ENCABEZADO}`}>Ubicación</TableHead>}
        <TableHead className={`hidden sm:table-cell ${ENCABEZADO}`}>Lectura</TableHead>
        <TableHead className={`w-14 pr-5 text-right ${ENCABEZADO}`}>
          <span className="sr-only">Acciones</span>
        </TableHead>
      </TableRow>
    </TableHeader>
  );
}

/**
 * Una fila de documento (Buscar, Departamento…). Más compacta: el número va en la
 * misma celda que el archivo, así la tabla cabe sin barra horizontal y se ve el menú ⋮.
 * Columnas: Documento | Persona o empresa | Fecha | (Ubicación) | Lectura | ⋮
 */
export function FilaDocumento({ d, mostrarUbicacion, alEliminar, alCambiar }: {
  d: Documento;
  mostrarUbicacion?: boolean;
  alEliminar?: (d: Documento) => void;
  alCambiar?: () => void; // después de mover
}) {
  return (
    <TableRow className="sgd-table-row group">
      {/* Documento: número en negrita (o el nombre del archivo si no tiene), y debajo archivo · tipo */}
      <TableCell className="max-w-[320px] px-5 py-3">
        <Link to={`/documentos/${d.id}`} className="group flex min-w-0 items-center gap-3">
          <MosaicoArchivo mime={d.mimeType} />
            <span className="min-w-0">
            <span className="flex min-w-0 items-center gap-2">
              <span className="truncate font-semibold tabular-nums text-slate-800 transition-colors group-hover:text-marca-800">
                {d.numeroDocumento ?? d.nombreOriginal}
              </span>
              {/* "Por aprobar" / "Rechazado": solo lo ven quien lo subió y el jefe */}
              <EstadoAprobacion estado={d.estadoAprobacion} />
            </span>
            <span className="block truncate text-xs text-muted-foreground" title={d.nombreOriginal}>
              {d.numeroDocumento ? `${d.nombreOriginal} · ${d.tipo}` : d.tipo}
            </span>
          </span>
        </Link>
      </TableCell>
      <TableCell className="max-w-[280px]">
        <Tercero nombre={d.nombre} rtn={d.rtn} />
      </TableCell>
      <TableCell className="hidden whitespace-nowrap tabular-nums text-muted-foreground md:table-cell">
        {d.fechaDocumento ? fecha(d.fechaDocumento) : '—'}
      </TableCell>
      {mostrarUbicacion && (
        <TableCell className="hidden max-w-[220px] text-muted-foreground lg:table-cell">
          <span className="block truncate" title={`${d.departamento}${d.carpeta ? ` › ${d.carpeta}` : ''}`}>
            {d.departamento}
            {d.carpeta && ` › ${d.carpeta}`}
          </span>
        </TableCell>
      )}
      <TableCell className="hidden whitespace-nowrap sm:table-cell">
        <EstadoLectura estado={d.estadoLectura} />
      </TableCell>
      <TableCell className="pr-5 text-right">
        <AccionesDocumento d={d} alEliminar={alEliminar} alCambiar={alCambiar} />
      </TableCell>
    </TableRow>
  );
}