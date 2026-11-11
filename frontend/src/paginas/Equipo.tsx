import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ArrowLeft, Crown, UserPlus, UserX } from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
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
 
const PERMISOS: { campo: Permiso; texto: string }[] = [
  { campo: 'puedeSubir', texto: 'Subir' },
  { campo: 'puedeDescargar', texto: 'Descargar' },
  { campo: 'puedeCrearCarpetas', texto: 'Crear carpetas' },
];
 
export default function Equipo() {
  const { id: departamentoId = '' } = useParams();
  const { usuario, permisosEn, recargarDepartamentos } = useSesion();
  const esAdmin = usuario?.rol === 'ADMIN';
  const departamento = permisosEn(departamentoId);
 
  const [version, setVersion] = useState(0);
  const [estado, setEstado] = useState<Estado | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [candidatos, setCandidatos] = useState<Candidato[]>([]);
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
    try {
      await api(`/departamentos/${departamentoId}/miembros`, {
        method: 'POST',
        body: JSON.stringify({ usuarioId: c.id }),
      });
      toast.success(`${c.nombre} agregado. Puede subir y descargar; no puede crear carpetas.`);
      setBusqueda('');
      setCandidatos([]);
      recargar();
    } catch (err) {
      toast.error(err instanceof ErrorApi ? err.message : 'No se pudo agregar.');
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

  // Un jefe no puede cambiar a otro jefe ni a si mismo; el ADMIN puede todo
  const editable = (m: Miembro) => esAdmin || !m.esJefe;
  const miembros = cargando ? null : (estado?.miembros ?? null);
 
  return (
    <div className="flex flex-col gap-6">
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
 
      {!cargando && estado?.error && (
        <Alert variant="destructive">
          <AlertDescription>{estado.error}</AlertDescription>
        </Alert>
      )}
 
      {/* ---- Agregar persona ---- */}
      {!estado?.error && (
        <Card>
          <CardHeader>
            <CardTitle className="font-display text-xl">Agregar persona</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="grid gap-2 sm:max-w-md">
              <Label htmlFor="buscar-persona">Nombre o correo (la persona ya debe tener cuenta)</Label>
              <Input
                id="buscar-persona"
                value={busqueda}
                onChange={(e) => {
                  setBusqueda(e.target.value);
                  if (e.target.value.trim().length < 2) setCandidatos([]);
                }}
                placeholder="Escribe al menos 2 letras"
                autoComplete="off"
              />
            </div>
            {busqueda.trim().length >= 2 && (
              <ul className="flex flex-col divide-y rounded-lg border sm:max-w-md">
                {candidatos.length === 0 && <li className="p-3 text-sm text-muted-foreground">Sin resultados.</li>}
                {candidatos.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-3 p-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{c.nombre}</p>
                      <p className="truncate text-sm text-muted-foreground">{c.correo}</p>
                    </div>
                    <Button size="sm" onClick={() => agregar(c)}>
                      <UserPlus aria-hidden="true" />
                      Agregar
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}
 
      {/* ---- Miembros y permisos ---- */}
      <Card className="gap-0 overflow-hidden py-0">
        <Table>
          <TableHeader className="bg-muted/60">
            <TableRow>
              <TableHead className="px-4">Persona</TableHead>
              {esAdmin && <TableHead className="text-center">Jefe</TableHead>}
              {PERMISOS.map((p) => (
                <TableHead key={p.campo} className="text-center">{p.texto}</TableHead>
              ))}
              <TableHead className="w-12"><span className="sr-only">Quitar</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {cargando &&
              Array.from({ length: 3 }, (_, i) => (
                <TableRow key={`carga-${i}`}>
                  <TableCell colSpan={6} className="px-4"><Skeleton className="h-6 w-full" /></TableCell>
                </TableRow>
              ))}
            {miembros?.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">Todavía no hay nadie en este departamento.</TableCell>
              </TableRow>
            )}
            {miembros?.map((m) => (
              <TableRow key={m.usuarioId} className={m.activo ? '' : 'opacity-50'}>
                <TableCell className="px-4">
                  <p className="flex items-center gap-1.5 font-medium">
                    {m.nombre}
                    {m.esJefe && <Crown className="size-4 text-amber-600" aria-label="Jefe" />}
                    {!m.activo && <span className="text-xs font-normal text-muted-foreground">(desactivado)</span>}
                  </p>
                  <p className="text-sm text-muted-foreground">{m.correo}</p>
                </TableCell>
                {esAdmin && (
                  <TableCell className="text-center">
                    <input
                      type="checkbox"
                      className="size-5 accent-primary"
                      checked={m.esJefe}
                      disabled={guardando === m.usuarioId}
                      onChange={(e) => cambiarPermiso(m, 'esJefe', e.target.checked)}
                      aria-label={`${m.nombre} es jefe`}
                    />
                  </TableCell>
                )}
                {PERMISOS.map((p) => (
                  <TableCell key={p.campo} className="text-center">
                    <input
                      type="checkbox"
                      className="size-5 accent-primary"
                      // el jefe tiene todo permitido, aunque la casilla este apagada
                      checked={m.esJefe || m[p.campo]}
                      disabled={m.esJefe || !editable(m) || guardando === m.usuarioId}
                      onChange={(e) => cambiarPermiso(m, p.campo, e.target.checked)}
                      aria-label={`${m.nombre}: ${p.texto}`}
                    />
                  </TableCell>
                ))}
                <TableCell className="pr-4 text-right">
                  {editable(m) && (
                    <Button variant="ghost" size="icon" onClick={() => setQuitar(m)} aria-label={`Quitar a ${m.nombre}`}>
                      <UserX aria-hidden="true" />
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
      <p className="text-xs text-muted-foreground">
        Los jefes tienen todos los permisos en su departamento. Solo un administrador nombra o quita jefes. Cada
        cambio queda en el historial de actividad.
      </p>
 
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