import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { MoreHorizontal, Pencil, Plus, Power, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { api, ErrorApi } from '@/api';
import { fechaHora } from '@/lib/formato';
import { useSesion } from '@/sesion';

interface DepartamentoAdmin {
  id: string;
  nombre: string;
  activo: boolean;
  creadoEn: string;
}
 
type Dialogo = { modo: 'crear' } | { modo: 'renombrar'; departamento: DepartamentoAdmin };
 
export default function AdminDepartamentos() {
  const { recargarDepartamentos } = useSesion();
  const [version, setVersion] = useState(0);
  const [lista, setLista] = useState<{ version: number; datos: DepartamentoAdmin[] } | null>(null);
  const [dialogo, setDialogo] = useState<Dialogo | null>(null);
  const [nombre, setNombre] = useState('');
  const [guardando, setGuardando] = useState(false);
 
  const cargando = lista?.version !== version;
 
  useEffect(() => {
    let vigente = true;
    api<DepartamentoAdmin[]>('/departamentos')
      .then((datos) => vigente && setLista({ version, datos }))
      .catch(() => {
        if (vigente) {
          setLista({ version, datos: [] });
          toast.error('No se pudieron cargar los departamentos.');
        }
      });
    return () => {
      vigente = false;
    };
  }, [version]);

  // depuess de un cambio: la lista y el menu lateral se actualizan
  async function actualizar() {
    setVersion((v) => v + 1);
    await recargarDepartamentos();
  }
 
  function abrir(d: Dialogo) {
    setNombre(d.modo === 'renombrar' ? d.departamento.nombre : '');
    setDialogo(d);
  }
 
  async function guardar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!dialogo) return;
    setGuardando(true);
    try {
      if (dialogo.modo === 'crear') {
        await api('/departamentos', { method: 'POST', body: JSON.stringify({ nombre: nombre.trim() }) });
        toast.success(`Departamento "${nombre.trim()}" creado. Ahora agrega a su equipo.`);
      } else {
        await api(`/departamentos/${dialogo.departamento.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ nombre: nombre.trim() }),
        });
        toast.success('Departamento renombrado.');
      }
      setDialogo(null);
      await actualizar();
    } catch (err) {
      toast.error(err instanceof ErrorApi ? err.message : 'No se pudo guardar.');
    } finally {
      setGuardando(false);
    }
  }
 
  async function activar(d: DepartamentoAdmin) {
    try {
      await api(`/departamentos/${d.id}`, { method: 'PATCH', body: JSON.stringify({ activo: !d.activo }) });
      toast.success(d.activo ? `"${d.nombre}" desactivado: nadie entra, salvo administradores.` : `"${d.nombre}" activado.`);
      await actualizar();
    } catch (err) {
      toast.error(err instanceof ErrorApi ? err.message : 'No se pudo cambiar.');
    }
  }
 
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-bold">Departamentos</h1>
          <p className="text-muted-foreground">No se borran: se desactivan, y sus documentos se conservan.</p>
        </div>
        <Button size="lg" onClick={() => abrir({ modo: 'crear' })}>
          <Plus aria-hidden="true" />
          Nuevo departamento
        </Button>
      </div>
 
      <Card className="gap-0 overflow-hidden py-0">
        <Table>
          <TableHeader className="bg-muted/60">
            <TableRow>
              <TableHead className="px-4">Nombre</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead>Creado</TableHead>
              <TableHead className="w-12"><span className="sr-only">Acciones</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {cargando &&
              Array.from({ length: 3 }, (_, i) => (
                <TableRow key={`carga-${i}`}>
                  <TableCell colSpan={4} className="px-4"><Skeleton className="h-6 w-full" /></TableCell>
                </TableRow>
              ))}
            {!cargando &&
              lista?.datos.map((d) => (
                <TableRow key={d.id} className={d.activo ? '' : 'opacity-60'}>
                  <TableCell className="px-4 font-medium">
                    <Link to={`/departamentos/${d.id}`} className="hover:underline">{d.nombre}</Link>
                  </TableCell>
                  <TableCell>
                    <Badge variant={d.activo ? 'secondary' : 'outline'}>{d.activo ? 'Activo' : 'Desactivado'}</Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{fechaHora(d.creadoEn)}</TableCell>
                  <TableCell className="pr-4 text-right">
                    <DropdownMenu modal={false}>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label={`Acciones de ${d.nombre}`}>
                          <MoreHorizontal aria-hidden="true" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem asChild>
                          <Link to={`/departamentos/${d.id}/equipo`}>
                            <Users aria-hidden="true" />
                            Equipo, jefes y submódulos
                          </Link>
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => abrir({ modo: 'renombrar', departamento: d })}>
                          <Pencil aria-hidden="true" />
                          Renombrar
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => activar(d)}>
                          <Power aria-hidden="true" />
                          {d.activo ? 'Desactivar' : 'Activar'}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
          </TableBody>
        </Table>
      </Card>
 
      <Dialog open={dialogo !== null} onOpenChange={(abierto) => !abierto && setDialogo(null)}>
        <DialogContent>
          <form onSubmit={guardar} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>{dialogo?.modo === 'renombrar' ? 'Renombrar departamento' : 'Nuevo departamento'}</DialogTitle>
              <DialogDescription>El nombre no puede repetirse.</DialogDescription>
            </DialogHeader>
            <div className="grid gap-2">
              <Label htmlFor="nombre-departamento">Nombre</Label>
              <Input
                id="nombre-departamento"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                required
                minLength={2}
                maxLength={100}
                autoFocus
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogo(null)}>Cancelar</Button>
              <Button type="submit" disabled={guardando || nombre.trim().length < 2}>
                {guardando ? 'Guardando…' : 'Guardar'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}