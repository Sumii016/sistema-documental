import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { AlertTriangle, ArrowLeft, FileSpreadsheet, FileText, Files, Loader2, Receipt, Sparkles, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import VisorImagen from '@/componentes/VisorImagen';
import VisorPdf from '@/componentes/VisorPdf';
import { cn } from '@/lib/utils';
import { api, ErrorApi } from '@/api';
import { ACEPTADOS, esExcel, EXTENSIONES_ACEPTADAS, hoy, MAX_MB, tamano, tipoDeArchivo } from '@/lib/documentos';
import { fecha } from '@/lib/formato';
import { useSesion } from '@/sesion';
import type { DatosLeidos, Documento, TipoDocumento } from '@/tipos';

// dos apartados: Factura u Otro documento
type Apartado = 'factura' | 'otro';

// solo los datos esenciales para encontrar el documento despues
interface Datos {
  numeroDocumento: string;
  rtn: string;
  nombre: string;
  fechaDocumento: string;
}
type Campo = keyof Datos;
const VACIO: Datos = { numeroDocumento: '', rtn: '', nombre: '', fechaDocumento: '' };

// la vista previa se arma en el navegador, con el archivo que se eligio (todavía no se ha subido)
interface Vista {
  archivo: File;
  datos: ArrayBuffer;
  tipo: string;
}

function CampoForm({ id, etiqueta, leido, children }: {
  id: string; etiqueta: string; leido: boolean; children: ReactNode;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>
        {etiqueta} <span className="font-normal text-muted-foreground">(opcional)</span>
      </Label>
      {children}
      {leido && (
        <p className="flex items-center gap-1 text-xs text-amber-800">
          <Sparkles className="size-3" aria-hidden="true" />
          Leído automáticamente, revisa
        </p>
      )}
    </div>
  );
}

function BotonApartado({ activo, icono, texto, alElegir }: {
  activo: boolean; icono: ReactNode; texto: string; alElegir: () => void;
}) {
  return (
    <button
      type="button"
      onClick={alElegir}
      aria-pressed={activo}
      className={cn(
        'flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-[15px] font-medium transition-colors',
        activo ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
      )}
    >
      {icono}
      {texto}
    </button>
  );
}

export default function SubirDocumento() {
  const navegar = useNavigate();
  const [params] = useSearchParams();
  const { departamentos } = useSesion();
  const permitidos = departamentos.filter((d) => d.puedeSubir);

  // valores iniciales: lo que viene en la URL (desde Facturas: ?tipo=FAC; desde una carpeta: ?departamento=&carpeta=)
  const [apartado, setApartado] = useState<Apartado>(() => (params.get('tipo') === 'FAC' ? 'factura' : 'otro'));
  const [tipoOtro, setTipoOtro] = useState(() => {
    const t = params.get('tipo');
    return t && t !== 'FAC' ? t : 'OTR';
  });
  const [departamentoId, setDepartamentoId] = useState(
    () => params.get('departamento') ?? (permitidos.length === 1 ? permitidos[0]!.id : ''),
  );
  const carpetaId = params.get('carpeta') ?? '';
  const [tipos, setTipos] = useState<TipoDocumento[]>([]);

  const [datos, setDatos] = useState<Datos>(VACIO);
  const [leidos, setLeidos] = useState<Set<Campo>>(new Set());
  const [vista, setVista] = useState<Vista | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [arrastrando, setArrastrando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [confirmar, setConfirmar] = useState(false); // "¿Guardar este documento?"
  const lecturaActual = useRef(0); // si eligen otro archivo, se ignora la lectura del anterior
  const datosActuales = useRef(datos);

  useEffect(() => {
    datosActuales.current = datos;
  }, [datos]);

  useEffect(() => {
    api<TipoDocumento[]>('/tipos-documento')
      .then((t) => setTipos(t.filter((x) => x.activo && x.codigo !== 'FAC')))
      .catch(() => setTipos([]));
  }, []);

  const archivo = vista?.archivo ?? null;
  // copia para el visor de PDF (pdf.js puede "consumir" el original) solo cambia si cambia el archivo
  const copiaPdf = useMemo(() => (vista?.tipo === 'application/pdf' ? vista.datos.slice(0) : null), [vista]);
  const tipo = apartado === 'factura' ? 'FAC' : tipoOtro;
  const esFactura = apartado === 'factura';

  function campo(nombre: Campo) {
    return {
      id: nombre,
      value: datos[nombre],
      className: cn('h-11', leidos.has(nombre) && 'border-amber-400 bg-amber-50'),
      onChange: (e: ChangeEvent<HTMLInputElement>) => {
        const valor = e.target.value;
        setDatos((d) => ({ ...d, [nombre]: valor }));
        // si la persona lo cambia, ya lo revisó: se quita el aviso
        setLeidos((s) => {
          const nuevo = new Set(s);
          nuevo.delete(nombre);
          return nuevo;
        });
      },
    };
  }

  /** lee el archivo en el servidor y llena SOLO los campos que esten vacios */
  async function leer(f: File) {
    const turno = ++lecturaActual.current;
    setLeyendo(true);
    try {
      const cuerpo = new FormData();
      cuerpo.append('archivo', f);
      const r = await api<{ campos: DatosLeidos; advertencias: string[] }>('/documentos/leer', {
        method: 'POST',
        body: cuerpo,
      });
      if (turno !== lecturaActual.current) return;

      const actual = datosActuales.current;
      const nuevo = { ...actual };
      const llenados = new Set<Campo>();
      for (const c of Object.keys(VACIO) as Campo[]) {
        const valor = r.campos[c];
        if (valor && !actual[c]) {
          nuevo[c] = valor;
          llenados.add(c);
        }
      }
      setDatos(nuevo);
      setLeidos(llenados);
      r.advertencias.forEach((a) => toast.warning(a));
    } catch {
      if (turno === lecturaActual.current) {
        toast.warning('No se pudieron leer los datos automáticamente. Llénalos a mano.');
      }
    } finally {
      if (turno === lecturaActual.current) setLeyendo(false);
    }
  }

  async function elegir(f?: File) {
    setError(null);
    if (!f) return;
    const mime = tipoDeArchivo(f);
    if (!ACEPTADOS.includes(mime)) {
      setError('Solo se aceptan PDF, PNG, JPEG o Excel (.xlsx, .xls).');
      return;
    }
    if (f.size > MAX_MB * 1024 * 1024) {
      setError(`El archivo pesa más de ${MAX_MB} MB.`);
      return;
    }
    // Archivo nuevo: se empieza de cero
    setDatos(VACIO);
    datosActuales.current = VACIO;
    setLeidos(new Set());
    setVista({ archivo: f, datos: await f.arrayBuffer(), tipo: mime });
    if (!esExcel(mime)) void leer(f); // los excel no se leen: ya traen sus datos
  }

  function quitar() {
    lecturaActual.current++;
    setVista(null);
    setLeyendo(false);
    setDatos(VACIO);
    setLeidos(new Set());
  }

  function alSoltar(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setArrastrando(false);
    void elegir(e.dataTransfer.files[0]);
  }

  /** Paso 1: validar y mostrar el resumen para confirmar */
  function revisar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (!departamentoId) return setError('Elige el departamento.');
    if (!archivo) return setError('Adjunta el documento.');
    setConfirmar(true);
  }

  /** Paso 2: la persona confirmó; se envía */
  async function guardar() {
    if (!archivo) return;
    const cuerpo = new FormData();
    cuerpo.append('departamentoId', departamentoId);
    if (carpetaId) cuerpo.append('carpetaId', carpetaId);
    cuerpo.append('tipo', tipo);
    for (const [clave, valor] of Object.entries(datos)) {
      if (valor.trim()) cuerpo.append(clave, valor.trim()); // los vacios no se mandan
    }
    cuerpo.append('archivo', archivo);

    setEnviando(true);
    try {
      const doc = await api<Documento>('/documentos', { method: 'POST', body: cuerpo });
      toast.success(esFactura ? 'Factura guardada.' : 'Documento guardado.');
      navegar(`/documentos/${doc.id}`, { replace: true });
    } catch (err) {
      setConfirmar(false);
      if (err instanceof ErrorApi) {
        setError(err.estado === 413 ? `El archivo pesa más de ${MAX_MB} MB.` : err.message);
      } else {
        setError('No se pudo conectar con el sistema. Inténtalo más tarde.');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setEnviando(false);
    }
  }

  // avisos para el resumen: lo que conviene revisar antes de guardar
  const nombreDepartamento = permitidos.find((d) => d.id === departamentoId)?.nombre ?? '';
  const nombreTipo = esFactura ? 'Factura' : (tipos.find((t) => t.codigo === tipoOtro)?.nombre ?? tipoOtro);
  const vacios = (Object.keys(VACIO) as Campo[]).filter((c) => !datos[c].trim());
  const avisos: string[] = [];
  if (leidos.size > 0) avisos.push(`${leidos.size} dato(s) los llenó el sistema y no los has corregido: compáralos con la vista previa.`);
  if (vacios.length > 0) avisos.push('Hay datos vacíos: sin ellos será más difícil encontrar el documento.');
  if (esFactura && datos.numeroDocumento && !/^\d{3}-\d{3}-\d{2}-\d{8}$/.test(datos.numeroDocumento.trim())) {
    avisos.push('El número no tiene el formato de factura del SAR (000-000-00-00000000). ¿Es realmente una factura?');
  }
  const RESUMEN: { etiqueta: string; valor: string }[] = [
    { etiqueta: 'Tipo', valor: nombreTipo },
    { etiqueta: 'Departamento', valor: carpetaId ? `${nombreDepartamento} (en la carpeta elegida)` : nombreDepartamento },
    { etiqueta: 'Archivo', valor: archivo?.name ?? '' },
    { etiqueta: esFactura ? 'Número de factura' : 'Número', valor: datos.numeroDocumento.trim() },
    { etiqueta: 'RTN', valor: datos.rtn.trim() },
    { etiqueta: esFactura ? 'Cliente o proveedor' : 'Persona o empresa', valor: datos.nombre.trim() },
    { etiqueta: 'Fecha', valor: datos.fechaDocumento ? fecha(datos.fechaDocumento) : '' },
  ];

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
      {/* ---- Título ---- */}
      <div>
        <Button variant="link" className="h-auto px-0" onClick={() => navegar(-1)}>
          <ArrowLeft aria-hidden="true" />
          Volver
        </Button>
        <h1 className="font-display text-4xl font-bold">{esFactura ? 'Subir factura' : 'Subir otro documento'}</h1>
        <p className="text-muted-foreground">
          Adjunta el archivo: el sistema intentará leer el número, el RTN, el nombre y la fecha.
        </p>
      </div>

      {/* ---- Apartado: Factura u Otro documento ---- */}
      <div className="flex w-full max-w-md gap-1 rounded-xl border bg-white p-1" role="group" aria-label="Qué vas a subir">
        <BotonApartado
          activo={esFactura}
          icono={<Receipt className="size-4" aria-hidden="true" />}
          texto="Factura"
          alElegir={() => setApartado('factura')}
        />
        <BotonApartado
          activo={!esFactura}
          icono={<Files className="size-4" aria-hidden="true" />}
          texto="Otro documento"
          alElegir={() => setApartado('otro')}
        />
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <form onSubmit={revisar} className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_420px]">
        {/* ---- Izquierda: el archivo y su vista previa ---- */}
        <div className="flex flex-col gap-4">
          {!vista ? (
            <label
              htmlFor="archivo"
              onDragOver={(e) => {
                e.preventDefault();
                setArrastrando(true);
              }}
              onDragLeave={() => setArrastrando(false)}
              onDrop={alSoltar}
              className={cn(
                'flex min-h-80 cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed bg-white p-8 text-center transition-colors hover:border-primary',
                arrastrando && 'border-primary bg-[#fbeaeb]',
              )}
            >
              <Upload className="size-10 text-primary" aria-hidden="true" />
              <span className="font-semibold">Arrastra {esFactura ? 'la factura' : 'el documento'} aquí</span>
              <span className="text-sm text-muted-foreground">
                o haz clic para elegirlo · PDF, imagen o Excel · máx. {MAX_MB} MB
              </span>
            </label>
          ) : (
            <Card className="gap-0 overflow-hidden py-0">
              {/* Barra con el nombre del archivo */}
              <div className="flex items-center gap-3 border-b p-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-md bg-[#fbeaeb] text-primary">
                  {leyendo ? <Loader2 className="animate-spin" aria-hidden="true" /> : <FileText aria-hidden="true" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{vista.archivo.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {tamano(vista.archivo.size)} · {leyendo ? 'leyendo datos…' : 'vista previa · aún no se ha guardado'}
                  </p>
                </div>
                <Button type="button" variant="outline" size="sm" asChild>
                  <label htmlFor="archivo" className="cursor-pointer">Cambiar</label>
                </Button>
                <Button type="button" variant="ghost" size="icon" aria-label="Quitar archivo" onClick={quitar}>
                  <X aria-hidden="true" />
                </Button>
              </div>
              {/* Vista previa */}
              <CardContent className="bg-muted/40 p-4">
                {copiaPdf ? (
                  <VisorPdf datos={copiaPdf} />
                ) : vista.tipo.startsWith('image/') ? (
                  <VisorImagen datos={vista.datos} tipo={vista.tipo} />
                ) : (
                  <div className="flex flex-col items-center gap-2 py-16 text-center text-muted-foreground">
                    <FileSpreadsheet className="size-12 text-emerald-700" aria-hidden="true" />
                    <p>Los archivos de Excel no tienen vista previa.</p>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
          <input
            id="archivo"
            type="file"
            accept={EXTENSIONES_ACEPTADAS}
            className="sr-only"
            onChange={(e) => {
              void elegir(e.target.files?.[0]);
              e.target.value = ''; // permite volver a elegir el mismo archivo
            }}
          />
        </div>

        {/* ---- Derecha: los datos ---- */}
        <Card className="lg:sticky lg:top-20">
          <CardContent className="flex flex-col gap-6">
            <div className="grid gap-4">
              <div className="grid gap-2">
                <Label htmlFor="departamento">Departamento</Label>
                <Select value={departamentoId} onValueChange={setDepartamentoId} disabled={Boolean(carpetaId)}>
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
              {!esFactura && (
                <div className="grid gap-2">
                  <Label htmlFor="tipo">Tipo de documento</Label>
                  <Select value={tipoOtro} onValueChange={setTipoOtro}>
                    <SelectTrigger id="tipo" className="h-11 w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {tipos.length === 0 && <SelectItem value={tipoOtro}>{tipoOtro}</SelectItem>}
                      {tipos.map((t) => (
                        <SelectItem key={t.codigo} value={t.codigo}>{t.nombre}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            <fieldset className="grid gap-4">
              <legend className="mb-3 font-display text-xl font-bold">Datos para encontrarlo</legend>
              <CampoForm
                id="numeroDocumento"
                etiqueta={esFactura ? 'Número de factura' : 'Número del documento'}
                leido={leidos.has('numeroDocumento')}
              >
                <Input
                  {...campo('numeroDocumento')}
                  maxLength={50}
                  placeholder={esFactura ? '000-001-01-00000001' : 'OC-2026-15 · ACT-2026-04'}
                />
              </CampoForm>
              <CampoForm id="rtn" etiqueta="RTN" leido={leidos.has('rtn')}>
                <Input {...campo('rtn')} inputMode="numeric" maxLength={16} pattern="[0-9 \-]{14,16}"
                  title="14 dígitos (se aceptan guiones)" placeholder="14 dígitos" />
              </CampoForm>
              <CampoForm
                id="nombre"
                etiqueta={esFactura ? 'Cliente o proveedor' : 'Persona o empresa'}
                leido={leidos.has('nombre')}
              >
                <Input {...campo('nombre')} minLength={2} maxLength={150} />
              </CampoForm>
              <CampoForm
                id="fechaDocumento"
                etiqueta={esFactura ? 'Fecha de emisión' : 'Fecha del documento'}
                leido={leidos.has('fechaDocumento')}
              >
                <Input {...campo('fechaDocumento')} type="date" max={hoy()} />
              </CampoForm>
            </fieldset>

            <p className="rounded-lg border border-[#f0d9a8] bg-[#fff8ec] p-3 text-sm text-[#6b4a0d]">
              Lo que está en amarillo lo leyó el sistema. Compáralo con la vista previa y corrígelo si hace falta.
            </p>

            <div className="flex flex-wrap justify-end gap-3 border-t pt-6">
              <Button asChild variant="outline" size="lg">
                <Link to={esFactura ? '/facturas' : '/otros'}>Cancelar</Link>
              </Button>
              <Button type="submit" size="lg" disabled={enviando || leyendo || !archivo}>
                {leyendo ? 'Leyendo…' : esFactura ? 'Guardar factura' : 'Guardar documento'}
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>

      {/* ---- ¿Guardar este documento? ---- */}
      <AlertDialog open={confirmar} onOpenChange={(a) => !a && !enviando && setConfirmar(false)}>
        <AlertDialogContent className="sm:max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>¿Guardar {esFactura ? 'esta factura' : 'este documento'}?</AlertDialogTitle>
            <AlertDialogDescription>Revisa que todo coincida con el documento.</AlertDialogDescription>
          </AlertDialogHeader>

          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            {RESUMEN.map((r) => (
              <div key={r.etiqueta} className="contents">
                <dt className="text-muted-foreground">{r.etiqueta}</dt>
                <dd className={cn('font-medium break-words', !r.valor && 'font-normal text-muted-foreground')}>
                  {r.valor || '(vacío)'}
                </dd>
              </div>
            ))}
          </dl>

          {avisos.length > 0 && (
            <ul className="flex flex-col gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              {avisos.map((a) => (
                <li key={a} className="flex gap-2">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  {a}
                </li>
              ))}
            </ul>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel disabled={enviando}>Revisar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault(); // se cierra cuando termina de guardar
                void guardar();
              }}
              disabled={enviando}
            >
              {enviando ? 'Guardando…' : 'Sí, guardar'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}