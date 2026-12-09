import { useEffect, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, FolderTree, ListChecks, MoreVertical, Pencil, Plus, Power } from 'lucide-react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import ConfigurarCampos from '@/componentes/ConfigurarCampos';
import { api, ErrorApi } from '@/api';
import {
  avisarCambioModulos, iconoDeModulo, pedirArbol, type Arbol, type ModuloArbol, type Submodulo,
} from '@/lib/modulos';
import { cn } from '@/lib/utils';

// Solo ADMIN (la ruta está dentro de RutaConRol y el backend lo vuelve a revisar con @Roles('ADMIN')).
// Nada se borra: módulos y submódulos se DESACTIVAN (desaparecen del menú y de Subir,
// pero sus documentos se siguen viendo y buscando).

type Tipo = Submodulo & { id: number };
const SIN_MODULO = 'ninguno';

type Dialogo =
  | { que: 'modulo'; modulo?: ModuloArbol }
  | { que: 'tipo'; tipo?: Tipo; moduloId?: number };

function error(e: unknown, porDefecto: string) {
  toast.error(e instanceof ErrorApi ? e.message : porDefecto);
}

function Estado({ activo }: { activo: boolean }) {
  return (
    <span
      className={cn(
        'rounded-full px-2 py-0.5 text-xs font-semibold',
        activo ? 'bg-emerald-50 text-emerald-700' : 'bg-muted text-muted-foreground',
      )}
    >
      {activo ? 'Activo' : 'Inactivo'}
    </span>
  );
}

/** Una fila de submódulo */
function FilaTipo({ t, alEditar, alActivar, alConfigurar }: {
  t: Tipo;
  alEditar: () => void;
  alActivar: () => void;
  alConfigurar: () => void;
}) {
  const campos = t.campos?.length ?? 0;
  return (
    <li className={cn('flex items-center gap-3 py-2.5', !t.activo && 'opacity-60')}>
      <code className="w-14 shrink-0 rounded bg-muted px-1.5 py-0.5 text-center text-xs font-semibold">{t.codigo}</code>
      <span className="min-w-0 flex-1 truncate">{t.nombre}</span>
      {campos > 0 && (
        <button type="button" onClick={alConfigurar} className="text-xs text-muted-foreground hover:text-foreground hover:underline">
          {campos} campo{campos === 1 ? '' : 's'}
        </button>
      )}
      <Estado activo={t.activo} />
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="size-8 text-muted-foreground" aria-label={`Acciones de ${t.nombre}`}>
            <MoreVertical aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={alEditar}>
            <Pencil aria-hidden="true" />
            Renombrar o cambiar de módulo
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={alConfigurar}>
            <ListChecks aria-hidden="true" />
            Campos y reconocimiento
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={alActivar}>
            <Power aria-hidden="true" />
            {t.activo ? 'Desactivar' : 'Activar'}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

export default function AdminModulos() {
  const [arbol, setArbol] = useState<Arbol | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [dialogo, setDialogo] = useState<Dialogo | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const [configurando, setConfigurando] = useState<Tipo | null>(null); // diálogo de campos

  // Campos de los diálogos
  const [nombre, setNombre] = useState('');
  const [orden, setOrden] = useState('0');
  const [codigo, setCodigo] = useState('');
  const [moduloDestino, setModuloDestino] = useState(SIN_MODULO);

  useEffect(() => {
    let vigente = true;
    pedirArbol()
      .then((a) => {
        if (!vigente) return;
        setArbol(a);
        setErrorCarga(null);
      })
      .catch((e: unknown) => vigente && setErrorCarga(e instanceof ErrorApi ? e.message : 'No se pudo cargar.'));
    return () => {
      vigente = false;
    };
  }, [version]);

  /** Después de cada cambio: recargar esta lista y el menú */
  function listo(mensaje: string) {
    toast.success(mensaje);
    setDialogo(null);
    setVersion((v) => v + 1);
    avisarCambioModulos();
  }

  function abrir(d: Dialogo) {
    if (d.que === 'modulo') {
      setNombre(d.modulo?.nombre ?? '');
      const siguiente = Math.max(0, ...(arbol?.modulos.map((m) => m.orden) ?? [0])) + 1;
      setOrden(String(d.modulo?.orden ?? siguiente));
    } else {
      setNombre(d.tipo?.nombre ?? '');
      setCodigo(d.tipo?.codigo ?? '');
      const destino = d.tipo ? d.tipo.moduloId : d.moduloId;
      setModuloDestino(destino ? String(destino) : SIN_MODULO);
    }
    setDialogo(d);
  }

  async function guardar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!dialogo) return;
    setTrabajando(true);
    try {
      if (dialogo.que === 'modulo') {
        const cuerpo = JSON.stringify({ nombre: nombre.trim(), orden: Number(orden) || 0 });
        if (dialogo.modulo) {
          await api(`/tipos-documento/modulos/${dialogo.modulo.id}`, { method: 'PATCH', body: cuerpo });
          listo('Módulo actualizado.');
        } else {
          await api('/tipos-documento/modulos', { method: 'POST', body: cuerpo });
          listo(`Módulo "${nombre.trim()}" creado. Agrégale submódulos para que aparezca en el menú.`);
        }
      } else {
        const moduloId = moduloDestino === SIN_MODULO ? null : Number(moduloDestino);
        if (dialogo.tipo) {
          await api(`/tipos-documento/${dialogo.tipo.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ nombre: nombre.trim(), moduloId }),
          });
          listo('Submódulo actualizado.');
        } else {
          await api('/tipos-documento', {
            method: 'POST',
            body: JSON.stringify({ codigo: codigo.trim().toUpperCase(), nombre: nombre.trim(), ...(moduloId ? { moduloId } : {}) }),
          });
          listo(`Submódulo "${nombre.trim()}" creado.`);
        }
      }
    } catch (err) {
      error(err, 'No se pudo guardar.');
    } finally {
      setTrabajando(false);
    }
  }

  async function activarModulo(m: ModuloArbol) {
    try {
      await api(`/tipos-documento/modulos/${m.id}`, { method: 'PATCH', body: JSON.stringify({ activo: !m.activo }) });
      listo(m.activo ? `"${m.nombre}" desactivado: ya no sale en el menú ni en Subir.` : `"${m.nombre}" activado.`);
    } catch (err) {
      error(err, 'No se pudo cambiar.');
    }
  }

  async function activarTipo(t: Tipo) {
    try {
      await api(`/tipos-documento/${t.id}`, { method: 'PATCH', body: JSON.stringify({ activo: !t.activo }) });
      listo(t.activo ? `"${t.nombre}" desactivado. Sus documentos se siguen viendo en Buscar.` : `"${t.nombre}" activado.`);
    } catch (err) {
      error(err, 'No se pudo cambiar.');
    }
  }

  /** Subir o bajar un módulo en el menú (intercambia el orden con el vecino) */
  async function mover(m: ModuloArbol, direccion: -1 | 1) {
    if (!arbol) return;
    const lista = arbol.modulos;
    const i = lista.findIndex((x) => x.id === m.id);
    const vecino = lista[i + direccion];
    if (!vecino) return;
    // Si tienen el mismo número de orden, se separan
    const ordenA = vecino.orden === m.orden ? m.orden + direccion : vecino.orden;
    try {
      await api(`/tipos-documento/modulos/${m.id}`, { method: 'PATCH', body: JSON.stringify({ orden: ordenA }) });
      await api(`/tipos-documento/modulos/${vecino.id}`, { method: 'PATCH', body: JSON.stringify({ orden: m.orden }) });
      setVersion((v) => v + 1);
      avisarCambioModulos();
    } catch (err) {
      error(err, 'No se pudo cambiar el orden.');
    }
  }

  const editando = dialogo?.que === 'tipo' ? dialogo.tipo : dialogo?.que === 'modulo' ? dialogo.modulo : undefined;

  return (
    <div className="flex flex-col gap-6">
      {/* ---- Título ---- */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-bold">Módulos</h1>
          <p className="max-w-2xl text-muted-foreground">
            Cada <strong>módulo</strong> agrupa <strong>submódulos</strong> (los tipos de documento). Nada se borra: si
            desactivas uno, desaparece del menú y de Subir, pero sus documentos se siguen viendo en Buscar.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="lg" onClick={() => abrir({ que: 'tipo' })} disabled={!arbol}>
            <Plus aria-hidden="true" />
            Nuevo submódulo
          </Button>
          <Button size="lg" onClick={() => abrir({ que: 'modulo' })} disabled={!arbol}>
            <FolderTree aria-hidden="true" />
            Nuevo módulo
          </Button>
        </div>
      </div>

      {errorCarga && (
        <Alert variant="destructive">
          <AlertDescription>{errorCarga}</AlertDescription>
        </Alert>
      )}

      {!arbol && !errorCarga && (
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-48 rounded-xl" />)}
        </div>
      )}

      {arbol && (
        <div className="grid items-start gap-4 md:grid-cols-2">
          {arbol.modulos.map((m, i) => {
            const Icono = iconoDeModulo(m.nombre);
            return (
              <Card key={m.id} className={cn('gap-3', !m.activo && 'opacity-70')}>
                <CardHeader className="flex flex-row items-center gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-marca-suave text-marca-oscuro">
                    <Icono className="size-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <CardTitle className="flex items-center gap-2 text-base">
                      <span className="truncate">{m.nombre}</span>
                      <Estado activo={m.activo} />
                    </CardTitle>
                    <CardDescription>
                      {m.tipos.length} submódulo{m.tipos.length === 1 ? '' : 's'}
                    </CardDescription>
                  </div>
                  <div className="flex items-center">
                    <Button variant="ghost" size="icon" className="size-8" disabled={i === 0} onClick={() => void mover(m, -1)} aria-label={`Subir ${m.nombre} en el menú`}>
                      <ArrowUp aria-hidden="true" />
                    </Button>
                    <Button variant="ghost" size="icon" className="size-8" disabled={i === arbol.modulos.length - 1} onClick={() => void mover(m, 1)} aria-label={`Bajar ${m.nombre} en el menú`}>
                      <ArrowDown aria-hidden="true" />
                    </Button>
                    <DropdownMenu modal={false}>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="size-8 text-muted-foreground" aria-label={`Acciones de ${m.nombre}`}>
                          <MoreVertical aria-hidden="true" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => abrir({ que: 'modulo', modulo: m })}>
                          <Pencil aria-hidden="true" />
                          Renombrar
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => abrir({ que: 'tipo', moduloId: m.id })}>
                          <Plus aria-hidden="true" />
                          Agregar submódulo
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => void activarModulo(m)}>
                          <Power aria-hidden="true" />
                          {m.activo ? 'Desactivar módulo' : 'Activar módulo'}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </CardHeader>
                <CardContent>
                  {m.tipos.length === 0 ? (
                    <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                      Sin submódulos: no aparece en el menú hasta que le agregues uno.
                      <Button size="sm" variant="outline" onClick={() => abrir({ que: 'tipo', moduloId: m.id })}>
                        <Plus aria-hidden="true" />
                        Agregar submódulo
                      </Button>
                    </div>
                  ) : (
                    <ul className="flex flex-col divide-y">
                      {(m.tipos as Tipo[]).map((t) => (
                        <FilaTipo
                          key={t.id}
                          t={t}
                          alEditar={() => abrir({ que: 'tipo', tipo: t })}
                          alActivar={() => void activarTipo(t)}
                          alConfigurar={() => setConfigurando(t)}
                        />
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            );
          })}

          {/* Tipos sin módulo */}
          {arbol.sueltos.length > 0 && (
            <Card className="gap-3">
              <CardHeader>
                <CardTitle className="text-base">Sin módulo</CardTitle>
                <CardDescription>Aparecen sueltos en el menú, debajo de los módulos.</CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="flex flex-col divide-y">
                  {(arbol.sueltos as Tipo[]).map((t) => (
                    <FilaTipo key={t.id} t={t} alEditar={() => abrir({ que: 'tipo', tipo: t })} alActivar={() => void activarTipo(t)} alConfigurar={() => setConfigurando(t)} />
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* ---- Diálogo: campos y palabras clave del submódulo ---- */}
      <ConfigurarCampos
        key={configurando?.id ?? 'cerrado'} // al abrir otro submódulo, el formulario empieza de cero
        tipo={configurando}
        alCerrar={() => setConfigurando(null)}
        alGuardar={() => {
          setConfigurando(null);
          setVersion((v) => v + 1);
          avisarCambioModulos();
        }}
      />

      {/* ---- Diálogo: crear / editar ---- */}
      <Dialog open={dialogo !== null} onOpenChange={(a) => !a && !trabajando && setDialogo(null)}>
        <DialogContent className="sm:max-w-md">
          <form onSubmit={guardar} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>
                {dialogo?.que === 'modulo'
                  ? editando ? 'Editar módulo' : 'Nuevo módulo'
                  : editando ? 'Editar submódulo' : 'Nuevo submódulo'}
              </DialogTitle>
              <DialogDescription>
                {dialogo?.que === 'modulo'
                  ? 'Un grupo del menú, por ejemplo "Inventario".'
                  : 'Un tipo de documento, por ejemplo "Inventario Motos". Es lo que se elige al subir.'}
              </DialogDescription>
            </DialogHeader>

            {dialogo?.que === 'tipo' && (
              <div className="grid gap-2">
                <Label htmlFor="d-codigo">Código</Label>
                <Input
                  id="d-codigo"
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
                  required
                  minLength={2}
                  maxLength={10}
                  pattern="[A-Z]{2,10}"
                  placeholder="Ej.: INM"
                  disabled={Boolean(editando)}
                  className="uppercase"
                />
                <p className="text-xs text-muted-foreground">
                  {editando
                    ? 'El código no se cambia: los documentos guardados lo usan.'
                    : '2 a 10 letras, sin espacios. No se puede cambiar después.'}
                </p>
              </div>
            )}

            <div className="grid gap-2">
              <Label htmlFor="d-nombre">Nombre</Label>
              <Input id="d-nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} required minLength={2} maxLength={100} autoFocus />
            </div>

            {dialogo?.que === 'modulo' && (
              <div className="grid gap-2">
                <Label htmlFor="d-orden">Posición en el menú</Label>
                <Input id="d-orden" type="number" min={0} max={999} value={orden} onChange={(e) => setOrden(e.target.value)} />
                <p className="text-xs text-muted-foreground">Menor número = más arriba. También puedes usar las flechas ↑ ↓.</p>
              </div>
            )}

            {dialogo?.que === 'tipo' && (
              <div className="grid gap-2">
                <Label htmlFor="d-modulo">Módulo</Label>
                <Select value={moduloDestino} onValueChange={setModuloDestino}>
                  <SelectTrigger id="d-modulo" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={SIN_MODULO}>Sin módulo (suelto en el menú)</SelectItem>
                    {arbol?.modulos.map((m) => (
                      <SelectItem key={m.id} value={String(m.id)}>
                        {m.nombre}
                        {m.activo ? '' : ' (inactivo)'}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" disabled={trabajando} onClick={() => setDialogo(null)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={trabajando || nombre.trim().length < 2}>
                {trabajando ? 'Guardando…' : 'Guardar'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}