import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { AlertTriangle, ArrowLeft, CheckCircle2, Copy, FileText, Loader2, Upload, X, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import SelectorCarpeta from '@/componentes/SelectorCarpeta';
import { cn } from '@/lib/utils';
import { api, ErrorApi } from '@/api';
import { ACEPTADOS, esZip, EXTENSIONES_CON_ZIP, MAX_MB, tamano, tipoDeArchivo, tipoPorNombre } from '@/lib/documentos';
import { abrirZip } from '@/lib/zip';
import { arbolActivo, arbolPermitido, pedirArbol, TIPO_PARA_TODOS, type Arbol } from '@/lib/modulos';
import { useSesion } from '@/sesion';

/** Archivos por petición (el backend acepta hasta 10) */
const POR_LOTE = 10;
/** Máximo de archivos por carga desde la página (para miles: el script del servidor) */
const MAX_ARCHIVOS = 200;
/** Las Facturas Cliente necesitan sus datos: se suben una por una */
const FACTURA_CLIENTE = 'FAC';

type Estado = 'EN_COLA' | 'SUBIENDO' | 'SUBIDO' | 'REPETIDO' | 'ERROR';

interface Fila {
  clave: string;
  archivo: File;
  estado: Estado;
  mensaje: string | null;
  documentoId: string | null;
}

interface RespuestaArchivo {
  nombre: string;
  estado: 'SUBIDO' | 'REPETIDO' | 'ERROR';
  mensaje: string | null;
  documentoId: string | null;
}

const ESTADOS: Record<Estado, { texto: string; clase: string }> = {
  EN_COLA: { texto: 'En cola', clase: 'text-muted-foreground' },
  SUBIENDO: { texto: 'Subiendo…', clase: 'text-primary' },
  SUBIDO: { texto: 'Subido', clase: 'text-emerald-700' },
  REPETIDO: { texto: 'Ya estaba', clase: 'text-amber-700' },
  ERROR: { texto: 'Error', clase: 'text-destructive' },
};

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Subir VARIOS documentos (o un .zip) a la vez. Se abre desde "Subir documento" cuando
 * se eligen 2 o más archivos o un ZIP (iniciales = esos archivos).
 */
export default function CargaMasiva({ iniciales, departamentoInicial, carpetaInicial, alVolver }: {
  iniciales?: File[];
  departamentoInicial?: string;
  carpetaInicial?: string;
  alVolver?: () => void;
} = {}) {
  const navegar = useNavigate();
  const [params] = useSearchParams();
  const { departamentos } = useSesion();
  const permitidos = departamentos.filter((d) => d.puedeSubir);

  const [departamentoId, setDepartamentoId] = useState(
    () => departamentoInicial || params.get('departamento') || (permitidos.length === 1 ? permitidos[0]!.id : ''),
  );
  const [carpetaId, setCarpetaId] = useState(() => carpetaInicial || params.get('carpeta') || '');
  const [abriendoZip, setAbriendoZip] = useState(false);
  const recibidos = useRef(false); // los archivos que llegaron desde "Subir documento" se agregan una sola vez
  const [rutaCarpeta, setRutaCarpeta] = useState('');
  const [arbolTodo, setArbolTodo] = useState<Arbol | null>(null);
  const [tipo, setTipo] = useState(TIPO_PARA_TODOS);
  const [filas, setFilas] = useState<Fila[]>([]);
  const [arrastrando, setArrastrando] = useState(false);
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancelar = useRef(false);

  useEffect(() => {
    let vigente = true;
    pedirArbol()
      .then((a) => vigente && setArbolTodo(arbolActivo(a)))
      .catch(() => vigente && setArbolTodo({ modulos: [], sueltos: [] }));
    return () => {
      vigente = false;
    };
  }, []);

  // Los archivos que se eligieron en "Subir documento" (2 o más, o un ZIP) entran de una vez
  useEffect(() => {
    if (recibidos.current || !iniciales?.length) return;
    recibidos.current = true;
    void agregar(iniciales);
    // solo al abrir
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Submódulos que puedo usar en el departamento elegido, menos Facturas Cliente
  const opcionesTipo = useMemo(() => {
    if (!arbolTodo) return [];
    const arbol = arbolPermitido(arbolTodo, permitidos.find((d) => d.id === departamentoId)?.tipoIds);
    return [
      ...arbol.modulos.flatMap((m) => m.tipos.map((t) => ({ codigo: t.codigo, texto: `${m.nombre} › ${t.nombre}` }))),
      ...arbol.sueltos.map((t) => ({ codigo: t.codigo, texto: t.nombre })),
    ].filter((o) => o.codigo !== FACTURA_CLIENTE);
  }, [arbolTodo, permitidos, departamentoId]);

  const cuenta = (e: Estado) => filas.filter((f) => f.estado === e).length;
  const pendientes = filas.filter((f) => f.estado === 'EN_COLA' || f.estado === 'ERROR');
  const terminados = filas.length - cuenta('EN_COLA') - cuenta('SUBIENDO');
  const progreso = filas.length ? Math.round((terminados / filas.length) * 100) : 0;

  /** Agrega archivos a la lista (los .zip se abren aquí); los que no sirven se avisan y no entran */
  async function agregar(lista: FileList | File[] | null) {
    if (!lista) return;
    setError(null);
    const nuevas: Fila[] = [];
    const rechazados: string[] = [];
    let sueltos: File[] = [];
    for (const f of Array.from(lista)) {
      if (!esZip(f)) {
        sueltos.push(f);
        continue;
      }
      setAbriendoZip(true);
      try {
        const { archivos, omitidos } = await abrirZip(f, MAX_ARCHIVOS);
        sueltos = [...sueltos, ...archivos];
        rechazados.push(...omitidos);
        toast.info(`${f.name}: ${archivos.length} documento(s) dentro.`);
      } catch {
        rechazados.push(`${f.name} (el ZIP está dañado o tiene contraseña)`);
      } finally {
        setAbriendoZip(false);
      }
    }
    for (const f of sueltos) {
      if (!ACEPTADOS.includes(tipoDeArchivo(f) || tipoPorNombre(f.name))) rechazados.push(`${f.name} (formato no permitido)`);
      else if (f.size > MAX_MB * 1024 * 1024) rechazados.push(`${f.name} (pesa más de ${MAX_MB} MB)`);
      else if (f.size === 0) rechazados.push(`${f.name} (está vacío)`);
      else nuevas.push({ clave: `${f.name}-${f.size}-${f.lastModified}`, archivo: f, estado: 'EN_COLA', mensaje: null, documentoId: null });
    }
    setFilas((actuales) => {
      const yaEstan = new Set(actuales.map((a) => a.clave));
      const sinRepetir = nuevas.filter((n) => !yaEstan.has(n.clave));
      const espacio = MAX_ARCHIVOS - actuales.length;
      if (sinRepetir.length > espacio) {
        toast.warning(`Máximo ${MAX_ARCHIVOS} archivos por carga. Se agregaron ${Math.max(espacio, 0)}.`);
      }
      return [...actuales, ...sinRepetir.slice(0, Math.max(espacio, 0))];
    });
    if (rechazados.length > 0) {
      setError(`No se agregaron ${rechazados.length}: ${rechazados.slice(0, 5).join(', ')}${rechazados.length > 5 ? '…' : ''}`);
    }
  }

  function alSoltar(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setArrastrando(false);
    void agregar(e.dataTransfer.files);
  }

  function actualizar(claves: string[], cambios: Partial<Fila>) {
    const set = new Set(claves);
    setFilas((fs) => fs.map((f) => (set.has(f.clave) ? { ...f, ...cambios } : f)));
  }

  /** Sube de 10 en 10, en orden. Un lote con problema no detiene a los demás. */
  async function subir() {
    setError(null);
    if (!departamentoId) return setError('Elige el departamento.');
    if (!tipo) return setError('Elige el submódulo.');
    if (pendientes.length === 0) return setError('Agrega archivos.');

    setSubiendo(true);
    cancelar.current = false;
    const cola = [...pendientes];
    for (let i = 0; i < cola.length && !cancelar.current; i += POR_LOTE) {
      const lote = cola.slice(i, i + POR_LOTE);
      const claves = lote.map((f) => f.clave);
      actualizar(claves, { estado: 'SUBIENDO', mensaje: null });

      const cuerpo = new FormData();
      cuerpo.append('departamentoId', departamentoId);
      if (carpetaId) cuerpo.append('carpetaId', carpetaId);
      cuerpo.append('tipo', tipo);
      for (const f of lote) cuerpo.append('archivos', f.archivo);

      try {
        const r = await api<RespuestaArchivo[]>('/documentos/lote', { method: 'POST', body: cuerpo });
        // la respuesta viene en el mismo orden en que se mandaron
        setFilas((fs) =>
          fs.map((f): Fila => {
            const pos = claves.indexOf(f.clave);
            if (pos === -1) return f;
            const res = r[pos];
            return res
              ? { ...f, estado: res.estado, mensaje: res.mensaje, documentoId: res.documentoId }
              : { ...f, estado: 'ERROR', mensaje: 'Sin respuesta del servidor' };
          }),
        );
      } catch (err) {
        if (err instanceof ErrorApi && err.estado === 429) {
          // muchas peticiones: se espera un minuto y se repite el mismo lote
          actualizar(claves, { estado: 'EN_COLA', mensaje: 'Esperando un momento para seguir…' });
          toast.info('Pausa de un minuto para no saturar el servidor; luego sigue sola.');
          await esperar(60_000);
          i -= POR_LOTE;
          continue;
        }
        const mensaje = err instanceof ErrorApi ? err.message : 'No se pudo subir este grupo';
        actualizar(claves, { estado: 'ERROR', mensaje });
        // sin permiso o submódulo no permitido: los demás lotes fallarían igual
        if (err instanceof ErrorApi && [400, 403, 404].includes(err.estado)) break;
      }
    }
    setSubiendo(false);
  }

  if (permitidos.length === 0) {
    return (
      <Alert>
        <AlertDescription>
          No tienes permiso para subir documentos en ningún departamento. Pídeselo a tu jefe de departamento.
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Button variant="link" className="h-auto px-0" onClick={() => (alVolver ? alVolver() : navegar(-1))}>
          <ArrowLeft aria-hidden="true" />
          Volver
        </Button>
        <h1 className="font-display text-4xl font-bold">Subir varios documentos</h1>
        <p className="text-muted-foreground">
          Sube muchos documentos a la vez a la misma carpeta. Los repetidos se saltan solos y la lectura de datos se hace
          después, en segundo plano.
        </p>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertTriangle aria-hidden="true" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        {/* ---- Izquierda: los archivos ---- */}
        <div className="flex flex-col gap-4">
          <label
            htmlFor="archivos"
            onDragOver={(e) => {
              e.preventDefault();
              setArrastrando(true);
            }}
            onDragLeave={() => setArrastrando(false)}
            onDrop={alSoltar}
            className={cn(
              'flex min-h-40 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed bg-white p-6 text-center transition-colors hover:border-primary',
              arrastrando && 'border-primary bg-marca-suave',
              subiendo && 'pointer-events-none opacity-60',
            )}
          >
            <Upload className="size-8 text-primary" aria-hidden="true" />
            {abriendoZip ? (
              <span className="flex items-center gap-2 font-semibold">
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                Abriendo el ZIP…
              </span>
            ) : (
              <span className="font-semibold">Arrastra más documentos o un .zip aquí</span>
            )}
            <span className="text-sm text-muted-foreground">
              o haz clic para elegirlos · PDF, imagen, Excel o ZIP · máx. {MAX_MB} MB cada uno · hasta {MAX_ARCHIVOS} por carga
            </span>
          </label>
          <input
            id="archivos"
            type="file"
            multiple
            accept={EXTENSIONES_CON_ZIP}
            className="sr-only"
            disabled={subiendo}
            onChange={(e) => {
              void agregar(e.target.files);
              e.target.value = '';
            }}
          />

          {filas.length > 0 && (
            <Card className="gap-0 overflow-hidden py-0">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b p-3 text-sm">
                <span className="font-semibold">{filas.length} archivo(s)</span>
                <span className="text-emerald-700">{cuenta('SUBIDO')} subidos</span>
                <span className="text-amber-700">{cuenta('REPETIDO')} ya estaban</span>
                <span className="text-destructive">{cuenta('ERROR')} con error</span>
                {!subiendo && (
                  <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setFilas([])}>
                    Limpiar lista
                  </Button>
                )}
              </div>
              {(subiendo || terminados > 0) && (
                <div className="h-1.5 bg-muted" role="progressbar" aria-valuenow={progreso} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full bg-primary transition-all" style={{ width: `${progreso}%` }} />
                </div>
              )}
              <div className="max-h-[480px] overflow-y-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Archivo</TableHead>
                      <TableHead className="w-24">Tamaño</TableHead>
                      <TableHead className="w-56">Estado</TableHead>
                      <TableHead className="w-10" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filas.map((f) => (
                      <TableRow key={f.clave}>
                        <TableCell className="max-w-0">
                          <span className="flex items-center gap-2">
                            <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                            {f.documentoId ? (
                              <Link to={`/documentos/${f.documentoId}`} className="truncate hover:underline">
                                {f.archivo.name}
                              </Link>
                            ) : (
                              <span className="truncate">{f.archivo.name}</span>
                            )}
                          </span>
                        </TableCell>
                        <TableCell className="text-muted-foreground">{tamano(f.archivo.size)}</TableCell>
                        <TableCell>
                          <span className={cn('flex items-center gap-1.5 text-sm font-medium', ESTADOS[f.estado].clase)}>
                            {f.estado === 'SUBIENDO' && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                            {f.estado === 'SUBIDO' && <CheckCircle2 className="size-4" aria-hidden="true" />}
                            {f.estado === 'REPETIDO' && <Copy className="size-4" aria-hidden="true" />}
                            {f.estado === 'ERROR' && <XCircle className="size-4" aria-hidden="true" />}
                            {ESTADOS[f.estado].texto}
                          </span>
                          {f.mensaje && <span className="block text-xs text-muted-foreground">{f.mensaje}</span>}
                        </TableCell>
                        <TableCell>
                          {!subiendo && f.estado !== 'SUBIDO' && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7"
                              aria-label={`Quitar ${f.archivo.name}`}
                              onClick={() => setFilas((fs) => fs.filter((x) => x.clave !== f.clave))}
                            >
                              <X aria-hidden="true" />
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </Card>
          )}
        </div>

        {/* ---- Derecha: a dónde van ---- */}
        <Card className="lg:sticky lg:top-6">
          <CardContent className="flex flex-col gap-5">
            <div className="grid gap-2">
              <Label htmlFor="departamento">Departamento</Label>
              <Select
                value={departamentoId}
                disabled={subiendo}
                onValueChange={(v) => {
                  setDepartamentoId(v);
                  setCarpetaId('');
                  setRutaCarpeta('');
                  setTipo(TIPO_PARA_TODOS);
                }}
              >
                <SelectTrigger id="departamento" className="h-11 w-full">
                  <SelectValue placeholder="Elige…" />
                </SelectTrigger>
                <SelectContent>
                  {permitidos.map((d) => (
                    <SelectItem key={d.id} value={d.id}>{d.nombre}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="carpeta">
                Carpeta <span className="font-normal text-muted-foreground">(recomendado)</span>
              </Label>
              <SelectorCarpeta
                id="carpeta"
                departamentoId={departamentoId}
                carpetaId={carpetaId}
                alCambiar={(id, ruta) => {
                  setCarpetaId(id);
                  setRutaCarpeta(ruta);
                }}
                alConocerRuta={setRutaCarpeta}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="tipo">Submódulo de todos</Label>
              <Select value={tipo} onValueChange={setTipo} disabled={subiendo || !arbolTodo}>
                <SelectTrigger id="tipo" className="h-11 w-full">
                  <SelectValue placeholder={arbolTodo ? 'Elige…' : 'Cargando…'} />
                </SelectTrigger>
                <SelectContent>
                  {opcionesTipo.map((o) => (
                    <SelectItem key={o.codigo} value={o.codigo}>{o.texto}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Si no sabes, deja “Otro”; después se puede cambiar. Las Facturas Cliente se suben una por una porque
                necesitan sus datos.
              </p>
            </div>

            <div className="rounded-lg bg-muted/50 p-3 text-sm">
              Van a <strong>{permitidos.find((d) => d.id === departamentoId)?.nombre ?? '—'}</strong>
              {' › '}
              <strong>{rutaCarpeta || 'raíz del departamento'}</strong>
            </div>

            {subiendo ? (
              <Button size="lg" variant="outline" onClick={() => (cancelar.current = true)}>
                Detener después de este grupo
              </Button>
            ) : (
              <Button size="lg" onClick={() => void subir()} disabled={pendientes.length === 0}>
                <Upload aria-hidden="true" />
                {cuenta('ERROR') > 0 && cuenta('EN_COLA') === 0
                  ? `Reintentar ${pendientes.length} con error`
                  : `Subir ${pendientes.length} archivo(s)`}
              </Button>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}