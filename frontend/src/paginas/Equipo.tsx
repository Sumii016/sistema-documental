import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ArrowLeft, ChevronDown, Crown, Search, UserPlus, Users, UserX } from 'lucide-react';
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
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { api, ErrorApi } from '@/api';
import { useSesion } from '@/sesion';

// GET /departamentos/:id/miembros
interface Miembro {
  usuarioId: string;
  nombre: string;
  correo: string;
  activo: boolean;
  esJefe: boolean;
  puedeSubir: boolean;
  puedeDescargar: boolean;
  puedeCrearCarpetas: boolean;
}
type Permiso = 'esJefe' | 'puedeSubir' | 'puedeDescargar' | 'puedeCrearCarpetas';

interface Candidato {
  id: string;
  nombre: string;
  correo: string;
}

interface Estado {
  clave: string;
  miembros: Miembro[] | null;
  error: string | null;
}

const PERMISOS: { campo: Exclude<Permiso, 'esJefe'>; texto: string }[] = [
  { campo: 'puedeSubir', texto: 'Subir' },
  { campo: 'puedeDescargar', texto: 'Descargar' },
  { campo: 'puedeCrearCarpetas', texto: 'Crear carpetas' },
];

// ============================================================
// Piezas (fuera del componente: no se recrean en cada render)
// ============================================================

function iniciales(nombre: string): string {
  return nombre
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}

function Avatar({ nombre, apagado }: { nombre: string; apagado?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`grid size-10 shrink-0 place-items-center rounded-full text-sm font-semibold ${
        apagado ? 'bg-muted text-muted-foreground' : 'bg-[#fbeaeb] text-[#a3111c]'
      }`}
    >
      {iniciales(nombre)}
    </span>
  );
}

function Persona({ nombre, correo, esJefe, activo = true }: {
  nombre: string;
  correo: string;
  esJefe?: boolean;
  activo?: boolean;
}) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar nombre={nombre} apagado={!activo} />
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 truncate font-semibold">
          <span className="truncate">{nombre}</span>
          {esJefe && <Crown className="size-4 shrink-0 text-amber-600" aria-label="Jefe" />}
          {!activo && <span className="text-xs font-normal text-muted-foreground">(desactivado)</span>}
        </p>
        <p className="truncate text-sm text-muted-foreground">{correo}</p>
      </div>
    </div>
  );
}

/** "Subir · Descargar" o "Solo ver" */
function resumen(m: Miembro): string {
  if (m.esJefe) return 'Jefe · todos los permisos';
  const activos = PERMISOS.filter((p) => m[p.campo]).map((p) => p.texto);
  return activos.length ? activos.join(' · ') : 'Solo ver';
}

/** Desplegable "Permisos ▾" con casillas (como el "edit ▾" del bloque). */
function MenuPermisos({ m, esAdmin, ocupado, alCambiar }: {
  m: Miembro;
  esAdmin: boolean;
  ocupado: boolean;
  alCambiar: (m: Miembro, campo: Permiso, valor: boolean) => void;
}) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" disabled={ocupado} aria-label={`Permisos de ${m.nombre}`}>
          Permisos
          <ChevronDown aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="text-xs text-muted-foreground">Permisos en este departamento</DropdownMenuLabel>
        {esAdmin && (
          <>
            <DropdownMenuCheckboxItem
              checked={m.esJefe}
              onSelect={(e) => e.preventDefault()} // el menú queda abierto para cambiar varias
              onCheckedChange={(v) => alCambiar(m, 'esJefe', v === true)}
            >
              <Crown className="text-amber-600" aria-hidden="true" />
              Jefe
            </DropdownMenuCheckboxItem>
            <DropdownMenuSeparator />
          </>
        )}
        {PERMISOS.map((p) => (
          <DropdownMenuCheckboxItem
            key={p.campo}
            // el jefe tiene todo permitido, aunque la casilla este apagada
            checked={m.esJefe || m[p.campo]}
            disabled={m.esJefe}
            onSelect={(e) => e.preventDefault()}
            onCheckedChange={(v) => alCambiar(m, p.campo, v === true)}
          >
            {p.texto}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ============================================================
// Página
// ============================================================

export default function Equipo() {
  const { id: departamentoId = '' } = useParams();
  const { usuario, permisosEn, recargarDepartamentos } = useSesion();
  const esAdmin = usuario?.rol === 'ADMIN';
  const departamento = permisosEn(departamentoId);

  const [version, setVersion] = useState(0);
  const [estado, setEstado] = useState<Estado | null>(null);
  const [dialogoAbierto, setDialogoAbierto] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [candidatos, setCandidatos] = useState<Candidato[]>([]);
  const [agregando, setAgregando] = useState<string | null>(null); // id de la persona que se esta agregando
  const [quitar, setQuitar] = useState<Miembro | null>(null);
  const [guardando, setGuardando] = useState<string | null>(null); // id de la persona que se esta guardando

  const clave = `${departamentoId}:${version}`;
  const cargando = estado?.clave !== clave;
  const recargar = () => setVersion((v) => v + 1);

  useEffect(() => {
    let vigente = true;
    api<Miembro[]>(`/departamentos/${departamentoId}/miembros`)
      .then((miembros) => vigente && setEstado({ clave, miembros, error: null }))
      .catch((e: unknown) => {
        const mensaje = e instanceof ErrorApi && e.estado === 403
          ? 'Solo el jefe del departamento o un administrador puede ver el equipo.'
          : 'No se pudo cargar el equipo.';
        if (vigente) setEstado({ clave, miembros: null, error: mensaje });
      });
    return () => {
      vigente = false;
    };
  }, [clave, departamentoId]);

  // buscar personas para agregar: espera 300 ms despues de la ultima tecla
  useEffect(() => {
    const q = busqueda.trim();
    if (q.length < 2) return;
    let vigente = true;
    const temporizador = setTimeout(() => {
      api<Candidato[]>(`/departamentos/${departamentoId}/candidatos?${new URLSearchParams({ q })}`)
        .then((c) => vigente && setCandidatos(c))
        .catch(() => vigente && setCandidatos([]));
    }, 300);
    return () => {
      vigente = false;
      clearTimeout(temporizador);
    };
  }, [busqueda, departamentoId]);

  async function cambiarPermiso(m: Miembro, campo: Permiso, valor: boolean) {
    setGuardando(m.usuarioId);
    try {
      await api(`/departamentos/${departamentoId}/miembros/${m.usuarioId}`, {
        method: 'PATCH',
        body: JSON.stringify({ [campo]: valor }),
      });
      recargar();
      if (m.usuarioId === usuario?.id) await recargarDepartamentos(); // si cambie mis propios permisos
    } catch (err) {
      toast.error(err instanceof ErrorApi ? err.message : 'No se pudo guardar.');
    } finally {
      setGuardando(null);
    }
  }

  async function agregar(c: Candidato) {
    setAgregando(c.id);
    try {
      await api(`/departamentos/${departamentoId}/miembros`, {
        method: 'POST',
        body: JSON.stringify({ usuarioId: c.id }),
      });
      toast.success(`${c.nombre} agregado. Puede subir y descargar; no puede crear carpetas.`);
      setCandidatos((lista) => lista.filter((x) => x.id !== c.id)); // ya no es candidato
      recargar();
    } catch (err) {
      toast.error(err instanceof ErrorApi ? err.message : 'No se pudo agregar.');
    } finally {
      setAgregando(null);
    }
  }

  async function confirmarQuitar() {
    if (!quitar) return;
    try {
      await api(`/departamentos/${departamentoId}/miembros/${quitar.usuarioId}`, { method: 'DELETE' });
      toast.success(`${quitar.nombre} ya no pertenece al departamento.`);
      setQuitar(null);
      recargar();
    } catch (err) {
      toast.error(err instanceof ErrorApi ? err.message : 'No se pudo quitar.');
    }
  }

  function cambiarDialogo(abierto: boolean) {
    setDialogoAbierto(abierto);
    if (!abierto) {
      setBusqueda('');
      setCandidatos([]);
    }
  }

  // Un jefe no puede cambiar a otro jefe ni a si mismo; el ADMIN puede todo
  const editable = (m: Miembro) => esAdmin || !m.esJefe;
  const miembros = cargando ? null : (estado?.miembros ?? null);
  const buscando = busqueda.trim().length >= 2;

  return (
    <div className="flex flex-col gap-6">
      {/* ---- Título ---- */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Button asChild variant="link" className="h-auto px-0">
            <Link to={`/departamentos/${departamentoId}`}>
              <ArrowLeft aria-hidden="true" />
              Volver a las carpetas
            </Link>
          </Button>
          <h1 className="font-display text-4xl font-bold">Equipo {departamento ? `· ${departamento.nombre}` : ''}</h1>
          <p className="text-muted-foreground">
            Todos pueden ver y buscar. Aquí decides quién puede subir, descargar y crear carpetas.
          </p>
        </div>
        {!estado?.error && (
          <Button size="lg" onClick={() => setDialogoAbierto(true)}>
            <UserPlus aria-hidden="true" />
            Agregar persona
          </Button>
        )}
      </div>

      {!cargando && estado?.error && (
        <Alert variant="destructive">
          <AlertDescription>{estado.error}</AlertDescription>
        </Alert>
      )}

      {/* ---- Miembros ---- */}
      {!estado?.error && (
        <Card className="gap-0 overflow-hidden py-0">
          <CardHeader className="gap-1 border-b px-5 pb-4 pt-5">
            <CardTitle className="flex items-center gap-2 text-base">
              <Users className="size-4 text-muted-foreground" aria-hidden="true" />
              Miembros {miembros ? `(${miembros.length})` : ''}
            </CardTitle>
            <CardDescription>Abre "Permisos" para cambiar lo que puede hacer cada persona. Se guarda al instante.</CardDescription>
          </CardHeader>

          <ul className="flex flex-col divide-y">
            {cargando &&
              Array.from({ length: 3 }, (_, i) => (
                <li key={`carga-${i}`} className="flex items-center gap-3 px-5 py-4">
                  <Skeleton className="size-10 rounded-full" />
                  <div className="flex flex-1 flex-col gap-1.5">
                    <Skeleton className="h-3.5 w-1/4" />
                    <Skeleton className="h-3 w-1/3" />
                  </div>
                </li>
              ))}

            {miembros?.length === 0 && (
              <li className="flex flex-col items-center gap-2 px-5 py-12 text-center">
                <span className="grid size-12 place-items-center rounded-full bg-muted text-muted-foreground">
                  <Users className="size-5" aria-hidden="true" />
                </span>
                <p className="font-semibold">Todavía no hay nadie en este departamento</p>
                <Button size="sm" className="mt-1" onClick={() => setDialogoAbierto(true)}>
                  <UserPlus aria-hidden="true" />
                  Agregar persona
                </Button>
              </li>
            )}

            {miembros?.map((m) => (
              <li
                key={m.usuarioId}
                className={`flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between ${
                  m.activo ? '' : 'opacity-60'
                }`}
              >
                <Persona nombre={m.nombre} correo={m.correo} esJefe={m.esJefe} activo={m.activo} />

                <div className="flex items-center gap-2 pl-[52px] sm:pl-0">
                  <span className="mr-1 text-sm text-muted-foreground">{resumen(m)}</span>
                  {editable(m) && (
                    <>
                      <MenuPermisos
                        m={m}
                        esAdmin={esAdmin}
                        ocupado={guardando === m.usuarioId}
                        alCambiar={cambiarPermiso}
                      />
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8 text-muted-foreground hover:text-destructive"
                        onClick={() => setQuitar(m)}
                        aria-label={`Quitar a ${m.nombre}`}
                      >
                        <UserX aria-hidden="true" />
                      </Button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <p className="text-xs text-muted-foreground">
        Los jefes tienen todos los permisos en su departamento. Solo un administrador nombra o quita jefes. Cada
        cambio queda en el historial de actividad.
      </p>

      {/* ---- Diálogo "Agregar persona" (estilo del bloque Invite) ---- */}
      <Dialog open={dialogoAbierto} onOpenChange={cambiarDialogo}>
        <DialogContent className="gap-5 sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Agregar personas a</DialogTitle>
            <DialogDescription className="text-base text-foreground/70">
              {departamento?.nombre ?? 'este departamento'}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-2">
            <Label htmlFor="buscar-persona">Nombre o correo</Label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="buscar-persona"
                value={busqueda}
                onChange={(e) => {
                  setBusqueda(e.target.value);
                  if (e.target.value.trim().length < 2) setCandidatos([]);
                }}
                placeholder="Escribe al menos 2 letras"
                autoComplete="off"
                maxLength={100}
                className="h-10 pl-9"
              />
            </div>
          </div>

          {/* Resultados de la búsqueda */}
          {buscando && (
            <ul className="flex max-h-56 flex-col divide-y overflow-y-auto rounded-lg border" aria-live="polite">
              {candidatos.length === 0 && (
                <li className="p-3 text-sm text-muted-foreground">
                  Sin resultados. La persona ya debe tener cuenta (la crea un administrador).
                </li>
              )}
              {candidatos.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 p-3">
                  <Persona nombre={c.nombre} correo={c.correo} />
                  <Button size="sm" disabled={agregando === c.id} onClick={() => agregar(c)}>
                    <UserPlus aria-hidden="true" />
                    {agregando === c.id ? 'Agregando…' : 'Agregar'}
                  </Button>
                </li>
              ))}
            </ul>
          )}

          {/* Miembros actuales (vista rápida) */}
          {!buscando && miembros && miembros.length > 0 && (
            <div className="flex flex-col gap-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                <Users className="size-3.5" aria-hidden="true" />
                Miembros
              </p>
              <ul className="flex max-h-56 flex-col gap-3 overflow-y-auto">
                {miembros.map((m) => (
                  <li key={m.usuarioId} className="flex items-center justify-between gap-3">
                    <Persona nombre={m.nombre} correo={m.correo} activo={m.activo} />
                    <span className="shrink-0 text-sm text-muted-foreground">{m.esJefe ? 'Jefe' : 'Miembro'}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <DialogFooter className="flex-col gap-3 sm:flex-col">
            <Button className="w-full bg-[#232323] hover:bg-black" onClick={() => cambiarDialogo(false)}>
              Listo
            </Button>
            <p className="text-center text-xs text-muted-foreground">
              Al agregarla, la persona puede subir y descargar, pero no crear carpetas. Lo cambias en "Permisos".
            </p>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ---- Confirmar quitar ---- */}
      <AlertDialog open={quitar !== null} onOpenChange={(abierto) => !abierto && setQuitar(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Quitar a {quitar?.nombre} del departamento?</AlertDialogTitle>
            <AlertDialogDescription>
              Dejará de ver las carpetas y documentos de este departamento. Su cuenta y sus otros departamentos no
              cambian.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={confirmarQuitar} className="bg-destructive text-white hover:bg-destructive/90">
              Quitar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}