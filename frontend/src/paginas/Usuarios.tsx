import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Copy, KeyRound, MoreHorizontal, Pencil, Plus, Power, RefreshCw, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { api, ErrorApi } from '@/api';
import { generarContrasena, MAX_CONTRASENA, MIN_CONTRASENA, REGLA_CONTRASENA } from '@/lib/contrasena';
import { fechaHora } from '@/lib/formato';
import { useSesion } from '@/sesion';
import { NOMBRE_ROL, type Rol, type UsuarioAdmin } from '@/tipos';

const ROLES: Rol[] = ['USUARIO', 'ADMIN'];
const DESCRIPCION_ROL: Record<Rol, string> = {
  USUARIO: 'Lo que puede hacer lo decide cada departamento (Equipo)',
  ADMIN: 'Todo: usuarios, departamentos, papelera y actividad',
};
const COLOR_ROL: Record<Rol, string> = {
  ADMIN: 'bg-[#232323] text-white',
  USUARIO: 'bg-slate-100 text-slate-700',
};

type Dialogo =
  | { tipo: 'crear' }
  | { tipo: 'editar'; u: UsuarioAdmin }
  | { tipo: 'contrasena'; u: UsuarioAdmin }
  | { tipo: 'estado'; u: UsuarioAdmin }
  | null;

function mensaje(e: unknown, porDefecto: string): string {
  return e instanceof ErrorApi ? e.message : porDefecto;
}

// ---------- Campo de contraseña con "Generar" y "Copiar" ----------
function CampoContrasena({ id, valor, cambiar }: { id: string; valor: string; cambiar: (v: string) => void }) {
  async function copiar() {
    try {
      await navigator.clipboard.writeText(valor);
      toast.success('Contraseña copiada.');
    } catch {
      toast.error('No se pudo copiar. Selecciónala y cópiala a mano.');
    }
  }
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>Contraseña</Label>
      <div className="flex gap-2">
        <Input id={id} value={valor} onChange={(e) => cambiar(e.target.value)} required
          minLength={MIN_CONTRASENA} maxLength={MAX_CONTRASENA} autoComplete="new-password" className="font-mono"
          // el navegador avisa antes de enviar; el backend vuelve a revisar
          pattern="(?=.*\p{L})(?=.*\d).+" title={REGLA_CONTRASENA} />
        <Button type="button" variant="outline" size="icon" aria-label="Generar contraseña segura"
          onClick={() => cambiar(generarContrasena())}>
          <RefreshCw aria-hidden="true" />
        </Button>
        <Button type="button" variant="outline" size="icon" aria-label="Copiar contraseña"
          disabled={!valor} onClick={copiar}>
          <Copy aria-hidden="true" />
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {REGLA_CONTRASENA} Entrégala en persona o por un medio aprobado por TI, nunca por chat.
      </p>
    </div>
  );
}

// ---------- Crear o editar ----------
function DialogoUsuario({ usuario, esYo, cerrar, listo }: {
  usuario: UsuarioAdmin | null; esYo: boolean; cerrar: () => void; listo: () => void;
}) {
  const editando = usuario !== null;
  const [correo, setCorreo] = useState(usuario?.correo ?? '');
  const [nombre, setNombre] = useState(usuario?.nombre ?? '');
  const [rol, setRol] = useState<Rol>(usuario?.rol ?? 'USUARIO');
  const [contrasena, setContrasena] = useState(() => (editando ? '' : generarContrasena()));
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function guardar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setEnviando(true);
    try {
            if (editando) {
        const cambios: { nombre?: string; rol?: Rol } = {};
        if (nombre.trim() !== usuario.nombre) cambios.nombre = nombre.trim();
        if (!esYo && rol !== usuario.rol) cambios.rol = rol;
        if (Object.keys(cambios).length > 0) {
          await api(`/usuarios/${usuario.id}`, { method: 'PATCH', body: JSON.stringify(cambios) });
        }
        toast.success('Usuario actualizado.');
      } else {
        await api('/usuarios', {
          method: 'POST',
          body: JSON.stringify({ correo: correo.trim(), nombre: nombre.trim(), rol, contrasena }),
        });
        toast.success(`Usuario ${correo.trim()} creado. Para que vea documentos, agrégalo en Departamentos → Equipo.`);
      }
      listo(); // cierra el diálogo y recarga la lista
    } catch (err) {
      setError(mensaje(err, 'No se pudo guardar.'));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Dialog open onOpenChange={(abierto) => !abierto && cerrar()}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={guardar} className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">{editando ? 'Editar usuario' : 'Nuevo usuario'}</DialogTitle>
            <DialogDescription>
              {editando ? usuario.correo : 'Puede entrar con cualquier correo: Gmail, Outlook u otro.'}
            </DialogDescription>
          </DialogHeader>

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {!editando && (
            <div className="grid gap-2">
              <Label htmlFor="u-correo">Correo</Label>
              <Input id="u-correo" type="email" required value={correo} onChange={(e) => setCorreo(e.target.value)}
                placeholder="tucorreo@ejemplo.com" autoComplete="off" />
            </div>
          )}

          <div className="grid gap-2">
            <Label htmlFor="u-nombre">Nombre</Label>
            <Input id="u-nombre" required minLength={2} maxLength={100} value={nombre}
              onChange={(e) => setNombre(e.target.value)} placeholder="Nombre y apellido" />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="u-rol">Rol</Label>
            <Select value={rol} onValueChange={(v) => setRol(v as Rol)} disabled={esYo}>
              <SelectTrigger id="u-rol" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROLES.map((r) => (
                  <SelectItem key={r} value={r}>
                    {NOMBRE_ROL[r]} — {DESCRIPCION_ROL[r]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {esYo && <p className="text-xs text-muted-foreground">No puedes cambiar tu propio rol.</p>}
          </div>

          {!editando && <CampoContrasena id="u-contrasena" valor={contrasena} cambiar={setContrasena} />}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={cerrar}>Cancelar</Button>
            <Button type="submit" disabled={enviando}>{enviando ? 'Guardando…' : editando ? 'Guardar cambios' : 'Crear usuario'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------- Restablecer contraseña ----------
function DialogoContrasena({ usuario, cerrar, listo }: { usuario: UsuarioAdmin; cerrar: () => void; listo: () => void }) {
  const [contrasena, setContrasena] = useState(() => generarContrasena());
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function guardar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setEnviando(true);
    try {
      await api(`/usuarios/${usuario.id}/contrasena`, { method: 'POST', body: JSON.stringify({ contrasena }) });
      toast.success('Contraseña restablecida. Sus sesiones abiertas se cerraron.');
      listo();
    } catch (err) {
      setError(mensaje(err, 'No se pudo restablecer.'));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Dialog open onOpenChange={(abierto) => !abierto && cerrar()}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={guardar} className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Restablecer contraseña</DialogTitle>
            <DialogDescription>{usuario.nombre} · {usuario.correo}</DialogDescription>
          </DialogHeader>
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <CampoContrasena id="r-contrasena" valor={contrasena} cambiar={setContrasena} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={cerrar}>Cancelar</Button>
            <Button type="submit" disabled={enviando}>{enviando ? 'Guardando…' : 'Restablecer'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------- Activar / desactivar ----------
function DialogoEstado({ usuario, cerrar, listo }: { usuario: UsuarioAdmin; cerrar: () => void; listo: () => void }) {
  const [enviando, setEnviando] = useState(false);
  const desactivar = usuario.activo;

  async function confirmar() {
    setEnviando(true);
    try {
      await api(`/usuarios/${usuario.id}`, { method: 'PATCH', body: JSON.stringify({ activo: !usuario.activo }) });
      toast.success(desactivar ? 'Usuario desactivado.' : 'Usuario activado.');
      listo();
    } catch (err) {
      toast.error(mensaje(err, 'No se pudo cambiar el estado.'));
      setEnviando(false);
    }
  }

  return (
    <AlertDialog open onOpenChange={(abierto) => !abierto && cerrar()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{desactivar ? `¿Desactivar a ${usuario.nombre}?` : `¿Activar a ${usuario.nombre}?`}</AlertDialogTitle>
          <AlertDialogDescription>
            {desactivar
              ? 'No podrá entrar al sistema y sus sesiones abiertas se cerrarán de inmediato. Su historial se conserva y puedes volver a activarlo.'
              : 'Podrá volver a entrar con su contraseña actual.'}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={enviando}>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            disabled={enviando}
            onClick={(e) => {
              e.preventDefault(); // no cerrar hasta que el backend responda
              void confirmar();
            }}
            className={cn(desactivar && 'bg-primary hover:bg-[#7a0d15]')}
          >
            {enviando ? 'Guardando…' : desactivar ? 'Desactivar' : 'Activar'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// ---------- Página ----------
interface Estado {
  version: number;
  lista: UsuarioAdmin[] | null;
  error: string | null;
}

export default function Usuarios() {
  const { usuario: actual } = useSesion();
  const [version, setVersion] = useState(0);
  const [estado, setEstado] = useState<Estado | null>(null);
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const [texto, setTexto] = useState('');

  useEffect(() => {
    let vigente = true;
    api<UsuarioAdmin[]>('/usuarios')
      .then((lista) => {
        if (vigente) setEstado({ version, lista, error: null });
      })
      .catch((e: unknown) => {
        if (vigente) setEstado({ version, lista: null, error: mensaje(e, 'No se pudo cargar la lista.') });
      });
    return () => {
      vigente = false;
    };
  }, [version]);

  const cerrar = () => setDialogo(null);
  const listo = () => {
    setDialogo(null);
    setVersion((v) => v + 1); // vuelve a pedir la lista
  };

  // Buscador en la misma página (la lista de usuarios es pequeña)
  const visibles = useMemo(() => {
    const t = texto.trim().toLowerCase();
    const lista = estado?.lista ?? [];
    return t ? lista.filter((u) => u.nombre.toLowerCase().includes(t) || u.correo.includes(t)) : lista;
  }, [estado, texto]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-bold">Usuarios</h1>
          <p className="text-muted-foreground">Los usuarios no se borran: se desactivan y quedan fuera de inmediato.</p>
        </div>
        <Button size="lg" onClick={() => setDialogo({ tipo: 'crear' })}>
          <Plus aria-hidden="true" />
          Nuevo usuario
        </Button>
      </div>

      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input aria-label="Buscar usuario" placeholder="Buscar por nombre o correo" value={texto}
          onChange={(e) => setTexto(e.target.value)} className="bg-white pl-9" />
      </div>

      {estado?.error && (
        <Alert variant="destructive">
          <AlertDescription>{estado.error}</AlertDescription>
        </Alert>
      )}

      <Card className="gap-0 overflow-hidden py-0">
        <Table>
          <TableHeader className="bg-muted/60">
            <TableRow>
              <TableHead className="px-4">Nombre</TableHead>
              <TableHead>Rol</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead>Último acceso</TableHead>
              <TableHead className="w-12"><span className="sr-only">Acciones</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {!estado &&
              Array.from({ length: 4 }, (_, i) => (
                <TableRow key={`carga-${i}`}>
                  <TableCell colSpan={5} className="px-4"><Skeleton className="h-8 w-full" /></TableCell>
                </TableRow>
              ))}

            {estado?.lista && visibles.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-12 text-center text-muted-foreground">No hay usuarios que coincidan.</TableCell>
              </TableRow>
            )}

            {visibles.map((u) => {
              const esYo = u.id === actual?.id;
              return (
                <TableRow key={u.id} className={cn(!u.activo && 'text-muted-foreground')}>
                  <TableCell className="px-4">
                    <div className="flex flex-col">
                      <span className="font-semibold">{u.nombre}{esYo && <span className="font-normal text-muted-foreground"> (tú)</span>}</span>
                      <span className="text-sm text-muted-foreground">{u.correo}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className={cn('border-transparent', COLOR_ROL[u.rol])}>{NOMBRE_ROL[u.rol]}</Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className={cn('border-transparent', u.activo ? 'bg-green-100 text-green-800' : 'bg-slate-100 text-slate-600')}>
                      {u.activo ? 'Activo' : 'Desactivado'}
                    </Badge>
                  </TableCell>
                  <TableCell className="tabular-nums">{u.ultimoAcceso ? fechaHora(u.ultimoAcceso) : 'Nunca'}</TableCell>
                  <TableCell className="pr-4 text-right">
                    <DropdownMenu modal={false}>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label={`Acciones de ${u.nombre}`}>
                          <MoreHorizontal aria-hidden="true" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => setDialogo({ tipo: 'editar', u })}>
                          <Pencil aria-hidden="true" />
                          Editar
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => setDialogo({ tipo: 'contrasena', u })}>
                          <KeyRound aria-hidden="true" />
                          Restablecer contraseña
                        </DropdownMenuItem>
                        {!esYo && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              onSelect={() => setDialogo({ tipo: 'estado', u })}
                              className={cn(u.activo && 'text-primary focus:text-primary')}
                            >
                              <Power aria-hidden="true" />
                              {u.activo ? 'Desactivar' : 'Activar'}
                            </DropdownMenuItem>
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>

      {/* Diálogos: se crean al abrir y se destruyen al cerrar (así empiezan siempre limpios) */}
      {dialogo?.tipo === 'crear' && <DialogoUsuario usuario={null} esYo={false} cerrar={cerrar} listo={listo} />}
      {dialogo?.tipo === 'editar' && (
        <DialogoUsuario usuario={dialogo.u} esYo={dialogo.u.id === actual?.id} cerrar={cerrar} listo={listo} />
      )}
      {dialogo?.tipo === 'contrasena' && <DialogoContrasena usuario={dialogo.u} cerrar={cerrar} listo={listo} />}
      {dialogo?.tipo === 'estado' && <DialogoEstado usuario={dialogo.u} cerrar={cerrar} listo={listo} />}
    </div>
  );
}