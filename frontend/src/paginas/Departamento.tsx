import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { ChevronRight, Folder, FolderInput, FolderPlus, MoreVertical, Pencil, Trash2, Upload, Users } from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableRow } from '@/components/ui/table';
import ExploradorCarpetas from '@/componentes/ExploradorCarpetas';
import {
  columnasDocumentos, EncabezadoDocumentos, FilaDocumento, FilasCargando, FilaVacia,
} from '@/componentes/TablaDocumentos';
import { api, ErrorApi } from '@/api';
import { useSesion } from '@/sesion';
import type { Documento, Pagina } from '@/tipos';

interface Tramo {
  id: string;
  nombre: string;
}

interface Contenido {
  departamento: Tramo;
  carpeta: Tramo | null;
  ruta: Tramo[];
  carpetas: Tramo[];
}

interface Estado {
  clave: string;
  contenido: Contenido | null;
  documentos: Documento[];
  error: string | null;
}

// Que dialogo esta abierto
type DialogoNombre = { modo: 'crear' } | { modo: 'renombrar'; carpeta: Tramo };
type DialogoEliminar = { tipo: 'carpeta'; id: string; nombre: string } | { tipo: 'documento'; id: string; nombre: string };
 
// Mismas columnas que FilaDocumento (sin Ubicación: ya estás dentro de la carpeta)
const COLUMNAS = columnasDocumentos(false);
 
export default function Departamento() {
  const { id: departamentoId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const carpetaId = params.get('carpeta') ?? '';
  const { usuario, departamentos, permisosEn } = useSesion();
  const permisos = permisosEn(departamentoId);
 
  const [version, setVersion] = useState(0); // al cambiar, se vuelve a cargar
  const [estado, setEstado] = useState<Estado | null>(null);
  const [dialogoNombre, setDialogoNombre] = useState<DialogoNombre | null>(null);
  const [nombre, setNombre] = useState('');
  const [eliminar, setEliminar] = useState<DialogoEliminar | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const [moviendo, setMoviendo] = useState<Tramo | null>(null); // carpeta que se esta moviendo
 
  const clave = `${departamentoId}:${carpetaId}:${version}`;
  const cargando = estado?.clave !== clave;
 
  useEffect(() => {
    let vigente = true;
    const q = new URLSearchParams({ departamentoId });
    if (carpetaId) q.set('carpetaId', carpetaId);
    const qDocs = new URLSearchParams(q);
    qDocs.set('porPagina', '100');

    // carpetas y documentos al mismo tiempo
    Promise.all([
      api<Contenido>(`/carpetas/contenido?${q}`),
      api<Pagina<Documento>>(`/documentos?${qDocs}`),
    ])
      .then(([contenido, docs]) => {
        if (vigente) setEstado({ clave, contenido, documentos: docs.datos, error: null });
      })
      .catch((e: unknown) => {
        const mensaje =
          e instanceof ErrorApi && e.estado === 404 ? 'Esa carpeta no existe o no es de tu departamento.' : 'No se pudo cargar.';
        if (vigente) setEstado({ clave, contenido: null, documentos: [], error: mensaje });
      });
    return () => {
      vigente = false;
    };
  }, [clave, departamentoId, carpetaId]);
 
  const recargar = () => setVersion((v) => v + 1);
 
  function abrir(carpeta?: string) {
    const q = new URLSearchParams();
    if (carpeta) q.set('carpeta', carpeta);
    setParams(q);
  }
 
  function abrirDialogoNombre(d: DialogoNombre) {
    setNombre(d.modo === 'renombrar' ? d.carpeta.nombre : '');
    setDialogoNombre(d);
  }
 
  async function guardarNombre(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!dialogoNombre) return;
    setTrabajando(true);
    try {
      if (dialogoNombre.modo === 'crear') {
        await api('/carpetas', {
          method: 'POST',
          body: JSON.stringify({ departamentoId, padreId: carpetaId || undefined, nombre: nombre.trim() }),
        });
        toast.success(`Carpeta "${nombre.trim()}" creada.`);
      } else {
        await api(`/carpetas/${dialogoNombre.carpeta.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ nombre: nombre.trim() }),
        });
        toast.success('Carpeta renombrada.');
      }
      setDialogoNombre(null);
      recargar();
    } catch (err) {
      toast.error(err instanceof ErrorApi ? err.message : 'No se pudo guardar.');
    } finally {
      setTrabajando(false);
    }
  }

  /** Mueve la carpeta (con todo lo de adentro) destino '' = la raiz de ese departamento */
  async function moverCarpeta(destino: string, ruta: string, deptoDestino: string) {
    if (!moviendo) return;
    setTrabajando(true);
    try {
      const otroDepto = deptoDestino !== departamentoId;
      const r = await api<{ carpetas: number; documentos: number; submodulosSinAsignar: string[] }>(
        `/carpetas/${moviendo.id}/padre`,
        {
          method: 'PATCH',
          body: JSON.stringify({ padreId: destino || null, ...(otroDepto && { departamentoId: deptoDestino }) }),
        },
      );
      const donde = otroDepto
        ? (departamentos.find((d) => d.id === deptoDestino)?.nombre ?? 'el otro departamento')
        : ruta || 'la raíz';
      toast.success(`"${moviendo.nombre}" movida a ${donde}: ${r.carpetas} carpeta(s) y ${r.documentos} documento(s).`);
      if (r.submodulosSinAsignar.length > 0) {
        toast.warning(
          `Ese departamento no tiene: ${r.submodulosSinAsignar.join(', ')}. Asígnalos en su Equipo para que su gente vea esos documentos.`,
          { duration: 10000 },
        );
      }
      setMoviendo(null);
      recargar();
    } catch (err) {
      toast.error(err instanceof ErrorApi ? err.message : 'No se pudo mover.');
    } finally {
      setTrabajando(false);
    }
  }

  async function confirmarEliminar() {
    if (!eliminar) return;
    setTrabajando(true);
    try {
      if (eliminar.tipo === 'carpeta') {
        const r = await api<{ carpetas: number; documentos: number }>(`/carpetas/${eliminar.id}`, { method: 'DELETE' });
        toast.success(`A la papelera: ${r.carpetas} carpeta(s) y ${r.documentos} documento(s).`);
      } else {
        await api(`/documentos/${eliminar.id}`, { method: 'DELETE' });
        toast.success('Documento enviado a la papelera.');
      }
      setEliminar(null);
      recargar();
    } catch (err) {
      toast.error(err instanceof ErrorApi ? err.message : 'No se pudo eliminar.');
    } finally {
      setTrabajando(false);
    }
  }
 
  const contenido = cargando ? null : (estado?.contenido ?? null);
  const subirAqui = `/subir?departamento=${departamentoId}${carpetaId ? `&carpeta=${carpetaId}` : ''}`;
  const vacio = contenido && contenido.carpetas.length === 0 && estado?.documentos.length === 0;

  return (
    <div className="flex flex-col gap-6">
      {/* ---- Ruta (migas de pan) y titulo ---- */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <nav aria-label="Ruta de carpetas" className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
            {contenido ? (
              <>
                <button type="button" className="hover:text-foreground hover:underline" onClick={() => abrir()}>
                  {contenido.departamento.nombre}
                </button>
                {contenido.ruta.map((t) => (
                  <span key={t.id} className="flex items-center gap-1">
                    <ChevronRight className="size-4" aria-hidden="true" />
                    <button type="button" className="hover:text-foreground hover:underline" onClick={() => abrir(t.id)}>
                      {t.nombre}
                    </button>
                  </span>
                ))}
              </>
            ) : (
              <Skeleton className="h-5 w-48" />
            )}
          </nav>
          <h1 className="truncate font-display text-4xl font-bold">
            {contenido ? (contenido.carpeta?.nombre ?? contenido.departamento.nombre) : ' '}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {permisos?.esJefe && (
            <Button asChild variant="outline" size="lg">
              <Link to={`/departamentos/${departamentoId}/equipo`}>
                <Users aria-hidden="true" />
                Equipo
              </Link>
            </Button>
          )}
          {permisos?.puedeCrearCarpetas && (
            <Button variant="outline" size="lg" onClick={() => abrirDialogoNombre({ modo: 'crear' })} disabled={!contenido}>
              <FolderPlus aria-hidden="true" />
              Nueva carpeta
            </Button>
          )}
          {permisos?.puedeSubir && (
            <Button asChild size="lg">
              <Link to={subirAqui}>
                <Upload aria-hidden="true" />
                Subir aquí (uno o varios)
              </Link>
            </Button>
          )}
        </div>
      </div>
 
      {!cargando && estado?.error && (
        <Alert variant="destructive">
          <AlertDescription>{estado.error}</AlertDescription>
        </Alert>
      )}
 
      {/* ---- contenido ---- */}
      <Card className="gap-0 overflow-hidden py-0">
        <CardHeader className="gap-1 px-5 pb-4 pt-5">
          <CardTitle className="text-base">Contenido</CardTitle>
          <CardDescription>
            {contenido
              ? `${contenido.carpetas.length} carpeta${contenido.carpetas.length === 1 ? '' : 's'} · ${
                  estado?.documentos.length ?? 0
                } documento${estado?.documentos.length === 1 ? '' : 's'}`
              : 'Cargando…'}
          </CardDescription>
        </CardHeader>
        <Table>
          <EncabezadoDocumentos />
          <TableBody>
            {cargando && <FilasCargando columnas={COLUMNAS} filas={4} />}

            {vacio && (
              <FilaVacia
                columnas={COLUMNAS}
                titulo="Esta carpeta está vacía"
                detalle={
                  permisos?.puedeSubir || permisos?.puedeCrearCarpetas
                    ? 'Sube un documento o crea una carpeta con los botones de arriba.'
                    : undefined
                }
              />
            )}

            {/* carpetas primero */}
            {!cargando && contenido?.carpetas.map((c) => (
              <TableRow key={c.id}>
                <TableCell colSpan={COLUMNAS - 1} className="px-5 py-3">
                  <button type="button" onClick={() => abrir(c.id)} className="group flex items-center gap-3 text-left">
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-600">
                      <Folder className="size-[18px] fill-amber-200" aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-semibold group-hover:underline">{c.nombre}</span>
                      <span className="text-xs text-muted-foreground">Carpeta</span>
                    </span>
                  </button>
                </TableCell>
                <TableCell className="pr-5 text-right">
                  {permisos?.esJefe && (
                    <DropdownMenu modal={false}>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-8 text-muted-foreground"
                          aria-label={`Acciones de la carpeta ${c.nombre}`}
                        >
                          <MoreVertical aria-hidden="true" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => abrirDialogoNombre({ modo: 'renombrar', carpeta: c })}>
                          <Pencil aria-hidden="true" />
                          Renombrar
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => setMoviendo(c)}>
                          <FolderInput aria-hidden="true" />
                          Mover a…
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          variant="destructive"
                          onSelect={() => setEliminar({ tipo: 'carpeta', id: c.id, nombre: c.nombre })}
                        >
                          <Trash2 aria-hidden="true" />
                          Mandar a la papelera
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </TableCell>
              </TableRow>
            ))}
 
            {/* luego los documentos */}
            {!cargando &&
              estado?.documentos.map((d) => (
                <FilaDocumento
                  key={d.id}
                  d={d}
                  alEliminar={(doc) => setEliminar({ tipo: 'documento', id: doc.id, nombre: doc.nombreOriginal })}
                  alCambiar={recargar}
                />
              ))}
          </TableBody>
        </Table>
      </Card>

      {/* ---- dialogo: mover carpeta (el ADMIN tambien puede elegir otro departamento) ---- */}
      <ExploradorCarpetas
        abierto={moviendo !== null}
        alCerrar={() => setMoviendo(null)}
        departamentoId={departamentoId}
        inicio={carpetaId}
        titulo={`Mover "${moviendo?.nombre ?? ''}"`}
        descripcion="Se mueve con todo lo que tiene adentro: subcarpetas y documentos."
        deshabilitar={carpetaId}
        ocultar={moviendo?.id}
        departamentos={usuario?.rol === 'ADMIN' ? departamentos : undefined}
        ocupado={trabajando}
        alElegir={moverCarpeta}
      />
 
      {/* ---- dialogo: nueva carpeta / renombrar ---- */}
      <Dialog open={dialogoNombre !== null} onOpenChange={(abierto) => !abierto && setDialogoNombre(null)}>
        <DialogContent>
          <form onSubmit={guardarNombre} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>{dialogoNombre?.modo === 'renombrar' ? 'Renombrar carpeta' : 'Nueva carpeta'}</DialogTitle>
              <DialogDescription>
                {dialogoNombre?.modo === 'renombrar'
                  ? 'El nombre no puede repetirse en el mismo lugar.'
                  : `Se creará dentro de "${contenido?.carpeta?.nombre ?? contenido?.departamento.nombre ?? ''}".`}
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-2">
              <Label htmlFor="nombre-carpeta">Nombre</Label>
              <Input
                id="nombre-carpeta"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                required
                maxLength={100}
                pattern={String.raw`[^\/\\]+`}
                title="Sin / ni \"
                autoFocus
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogoNombre(null)}>Cancelar</Button>
              <Button type="submit" disabled={trabajando || !nombre.trim()}>
                {trabajando ? 'Guardando…' : 'Guardar'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
 
      {/* ---- dialogo: mandar a la papelera ---- */}
      <AlertDialog open={eliminar !== null} onOpenChange={(abierto) => !abierto && setEliminar(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Mandar "{eliminar?.nombre}" a la papelera?</AlertDialogTitle>
            <AlertDialogDescription>
              {eliminar?.tipo === 'carpeta'
                ? 'Se van con ella sus subcarpetas y documentos. Nadie del departamento los verá. Solo un administrador puede restaurarlos.'
                : 'Nadie del departamento lo verá. Solo un administrador puede restaurarlo.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={trabajando}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault(); // se cierra cuando termina, no antes
                void confirmarEliminar();
              }}
              disabled={trabajando}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {trabajando ? 'Enviando…' : 'Mandar a la papelera'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}