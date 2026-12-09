import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, Copy, Pencil, Plus, Power, Printer, Settings2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import SelectorCarpeta from '@/componentes/SelectorCarpeta';
import { api, ErrorApi } from '@/api';
import { fechaHora } from '@/lib/formato';
import { useSesion } from '@/sesion';

// Solo ADMIN: qué impresora manda a qué departamento.
// Cada impresora deja sus escaneos en su subcarpeta de la carpeta de red; el SGD los guarda
// POR APROBAR en el departamento elegido. El backend lo vuelve a validar todo.

interface Fuente {
  id: number;
  nombre: string;
  subcarpeta: string;
  departamentoId: string;
  departamento: string;
  carpetaId: string | null;
  carpeta: string | null;
  activo: boolean;
  ultimoRecibidoEn: string | null;
}

/** Lo que TI escribe en la impresora (todas iguales salvo la subcarpeta) */
interface Configuracion {
  activo: boolean;
  servidor: string;
  recurso: string;
  usuario: string;
}

interface Formulario {
  id: number | null; // null = nueva
  nombre: string;
  subcarpeta: string;
  departamentoId: string;
  carpetaId: string;
}

const VACIO: Formulario = { id: null, nombre: '', subcarpeta: '', departamentoId: '', carpetaId: '' };

/** "Xerox Finanzas (SPS)" -> "xerox-finanzas-sps" (se propone; se puede cambiar) */
const aSubcarpeta = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

export default function AdminEscaneres() {
  const { departamentos } = useSesion();
  const destinos = departamentos.filter((d) => !d.esHistorico);
  const [version, setVersion] = useState(0);
  const [fuentes, setFuentes] = useState<{ version: number; lista: Fuente[] } | null>(null);
  const [form, setForm] = useState<Formulario | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [config, setConfig] = useState<Configuracion | null>(null);
  const [datosDe, setDatosDe] = useState<{ nombre: string; subcarpeta: string; carpetaCreada?: boolean } | null>(null);
  const cargando = fuentes?.version !== version;

  useEffect(() => {
    let vigente = true;
    api<Fuente[]>('/escaneos/fuentes')
      .then((lista) => vigente && setFuentes({ version, lista }))
      .catch(() => {
        if (vigente) {
          setFuentes({ version, lista: [] });
          toast.error('No se pudieron cargar las impresoras.');
        }
      });
    return () => {
      vigente = false;
    };
  }, [version]);

  useEffect(() => {
    api<Configuracion>('/escaneos/fuentes/configuracion')
      .then(setConfig)
      .catch(() => setConfig(null));
  }, []);

  async function guardar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!form) return;
    if (!form.departamentoId) return toast.error('Elige el departamento.');
    setGuardando(true);
    try {
      const cuerpo = {
        nombre: form.nombre.trim(),
        departamentoId: form.departamentoId,
        carpetaId: form.carpetaId || null,
        ...(form.id === null ? { subcarpeta: form.subcarpeta.trim() } : {}),
      };
      const r = await api<{ nombre: string; subcarpeta: string; carpetaCreada?: boolean }>(
        form.id === null ? '/escaneos/fuentes' : `/escaneos/fuentes/${form.id}`,
        { method: form.id === null ? 'POST' : 'PATCH', body: JSON.stringify(cuerpo) },
      );
      toast.success(form.id === null ? 'Impresora agregada.' : 'Cambios guardados.');
      // nueva: se muestran de una vez los datos para configurar la impresora
      if (form.id === null) setDatosDe({ nombre: r.nombre, subcarpeta: r.subcarpeta, carpetaCreada: r.carpetaCreada });
      setForm(null);
      setVersion((v) => v + 1);
    } catch (err) {
      toast.error(err instanceof ErrorApi ? err.message : 'No se pudo guardar.');
    } finally {
      setGuardando(false);
    }
  }

  async function activar(f: Fuente) {
    try {
      await api(`/escaneos/fuentes/${f.id}`, { method: 'PATCH', body: JSON.stringify({ activo: !f.activo }) });
      toast.success(f.activo ? `${f.nombre} ya no envía escaneos.` : `${f.nombre} vuelve a enviar escaneos.`);
      setVersion((v) => v + 1);
    } catch (err) {
      toast.error(err instanceof ErrorApi ? err.message : 'No se pudo cambiar.');
    }
  }

  const lista = fuentes?.lista ?? [];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-3 font-display text-4xl font-bold">
            <Printer className="size-8 text-primary" aria-hidden="true" />
            Escáneres
          </h1>
          <p className="text-muted-foreground">
            Cada impresora deja sus escaneos en su subcarpeta. El sistema los guarda <strong>por aprobar</strong> en el
            departamento elegido y le aparecen al jefe en <strong>Aprobaciones</strong>.
          </p>
        </div>
        <Button size="lg" onClick={() => setForm(VACIO)}>
          <Plus aria-hidden="true" />
          Agregar impresora
        </Button>
      </div>

      {config && !config.activo && (
        <p className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          Los escaneos están desactivados en este servidor: falta ESCANEOS_CARPETA en la configuración. Puedes registrar
          las impresoras, pero no se importará nada hasta que TI la agregue.
        </p>
      )}

      <Card className="gap-0 overflow-hidden py-0">
        <Table>
          <TableHeader className="sgd-table-header">
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-5">Impresora</TableHead>
              <TableHead>Subcarpeta</TableHead>
              <TableHead>Manda a</TableHead>
              <TableHead>Último escaneo</TableHead>
              <TableHead className="pr-5 text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {cargando ? (
              <TableRow>
                <TableCell colSpan={5} className="px-5">
                  <Skeleton className="h-8 w-full" />
                </TableCell>
              </TableRow>
            ) : lista.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                  Todavía no hay impresoras. Agrega la primera.
                </TableCell>
              </TableRow>
            ) : (
              lista.map((f) => (
                <TableRow key={f.id} className={f.activo ? '' : 'opacity-60'}>
                  <TableCell className="pl-5 font-medium">
                    {f.nombre} {!f.activo && <Badge variant="outline">Desactivada</Badge>}
                  </TableCell>
                  <TableCell>
                    <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{f.subcarpeta}</code>
                  </TableCell>
                  <TableCell className="text-sm">
                    {f.departamento}
                    {f.carpeta ? ` › ${f.carpeta}` : ' › (raíz)'}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {f.ultimoRecibidoEn ? fechaHora(f.ultimoRecibidoEn) : 'Nunca'}
                  </TableCell>
                  <TableCell className="pr-5">
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="outline" onClick={() => setDatosDe({ nombre: f.nombre, subcarpeta: f.subcarpeta })}>
                        <Settings2 aria-hidden="true" />
                        Datos para la Xerox
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setForm({
                            id: f.id,
                            nombre: f.nombre,
                            subcarpeta: f.subcarpeta,
                            departamentoId: f.departamentoId,
                            carpetaId: f.carpetaId ?? '',
                          })
                        }
                      >
                        <Pencil aria-hidden="true" />
                        Editar
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => void activar(f)}>
                        <Power aria-hidden="true" />
                        {f.activo ? 'Desactivar' : 'Activar'}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>

      <Dialog open={form !== null} onOpenChange={(a) => !a && !guardando && setForm(null)}>
        <DialogContent>
          {form && (
            <form onSubmit={(e) => void guardar(e)} className="flex flex-col gap-4">
              <DialogHeader>
                <DialogTitle>{form.id === null ? 'Agregar impresora' : `Editar ${form.nombre}`}</DialogTitle>
                <DialogDescription>
                  La subcarpeta debe ser la misma que TI configuró en la impresora (en su libreta de direcciones,
                  carpeta de red SMB).
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-2">
                <Label htmlFor="f-nombre">Nombre</Label>
                <Input
                  id="f-nombre"
                  value={form.nombre}
                  maxLength={100}
                  required
                  placeholder="Xerox Finanzas (San Pedro Sula)"
                  onChange={(e) => {
                    const nombre = e.target.value;
                    setForm((f) =>
                      f && {
                        ...f,
                        nombre,
                        // en una nueva, la subcarpeta sigue al nombre mientras nadie la toque
                        subcarpeta: f.id === null && f.subcarpeta === aSubcarpeta(f.nombre) ? aSubcarpeta(nombre) : f.subcarpeta,
                      },
                    );
                  }}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="f-sub">Subcarpeta</Label>
                <Input
                  id="f-sub"
                  value={form.subcarpeta}
                  disabled={form.id !== null}
                  required
                  pattern="[a-z0-9][a-z0-9_\-]{1,59}"
                  title="Minúsculas, números, - y _"
                  className="font-mono"
                  onChange={(e) => {
                    const subcarpeta = e.target.value.toLowerCase();
                    setForm((f) => f && { ...f, subcarpeta });
                  }}
                />
                {form.id !== null && (
                  <p className="text-xs text-muted-foreground">No se cambia: es la que tiene configurada la impresora.</p>
                )}
              </div>
              <div className="grid gap-2">
                <Label htmlFor="f-depto">Departamento</Label>
                <Select
                  value={form.departamentoId}
                  onValueChange={(v) => setForm((f) => f && { ...f, departamentoId: v, carpetaId: '' })}
                >
                  <SelectTrigger id="f-depto" className="w-full">
                    <SelectValue placeholder="Elige…" />
                  </SelectTrigger>
                  <SelectContent>
                    {destinos.map((d) => (
                      <SelectItem key={d.id} value={d.id}>{d.nombre}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {form.departamentoId && (
                <div className="grid gap-2">
                  <Label htmlFor="f-carpeta">
                    Carpeta <span className="font-normal text-muted-foreground">(opcional)</span>
                  </Label>
                  <SelectorCarpeta
                    id="f-carpeta"
                    departamentoId={form.departamentoId}
                    carpetaId={form.carpetaId}
                    alCambiar={(carpetaId) => setForm((f) => f && { ...f, carpetaId })}
                  />
                </div>
              )}
              <DialogFooter>
                <Button type="button" variant="outline" disabled={guardando} onClick={() => setForm(null)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={guardando}>
                  {guardando ? 'Guardando…' : 'Guardar'}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* ---- Datos para configurar la impresora (TI los copia en su página web) ---- */}
      <Dialog open={datosDe !== null} onOpenChange={(a) => !a && setDatosDe(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Configurar {datosDe?.nombre}</DialogTitle>
            <DialogDescription>
              En la página web de la impresora: <strong>Address Book → Add Contact → Network (SMB) +</strong>. Todas las
              impresoras llevan los mismos datos; solo cambia <strong>Document Path</strong>.
            </DialogDescription>
          </DialogHeader>
          {datosDe?.carpetaCreada === false && (
            <p className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              No se pudo crear la subcarpeta en el servidor. Pídele a TI que cree “{datosDe.subcarpeta}” dentro de la
              carpeta de escaneos.
            </p>
          )}
          {config && datosDe && (
            <dl className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-2 text-sm">
              {[
                ['Type', 'Host Name'],
                ['Host Name', config.servidor],
                ['Share', config.recurso],
                ['Document Path', datosDe.subcarpeta],
                ['Login Name', config.usuario],
              ].map(([campo, valor]) => (
                <div key={campo} className="contents">
                  <dt className="text-muted-foreground">{campo}</dt>
                  <dd className="font-mono font-semibold">{valor}</dd>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-7"
                    aria-label={`Copiar ${campo}`}
                    onClick={() => void navigator.clipboard?.writeText(valor!).then(() => toast.success(`${campo} copiado.`))}
                  >
                    <Copy aria-hidden="true" />
                  </Button>
                </div>
              ))}
              <dt className="text-muted-foreground">Password</dt>
              <dd className="col-span-2 text-muted-foreground">La que tiene TI (nunca se guarda en el SGD)</dd>
            </dl>
          )}
          <p className="text-xs text-muted-foreground">
            En los ajustes de escaneo de la impresora: PDF, 300 dpi, blanco y negro o grises. Para escanear: Scan To →
            este contacto.
          </p>
          <DialogFooter>
            <Button onClick={() => setDatosDe(null)}>Listo</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}