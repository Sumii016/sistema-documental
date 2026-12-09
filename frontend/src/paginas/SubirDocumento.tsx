import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { AlertTriangle, ArrowLeft, FileSpreadsheet, FileText, Loader2, Sparkles, Upload, X } from 'lucide-react';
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
import SelectorCarpeta from '@/componentes/SelectorCarpeta';
import VisorImagen from '@/componentes/VisorImagen';
import VisorPdf from '@/componentes/VisorPdf';
import { cn } from '@/lib/utils';
import { api, ErrorApi } from '@/api';
import { ACEPTADOS, esExcel, esZip, EXTENSIONES_CON_ZIP, hoy, MAX_MB, tamano, tipoDeArchivo } from '@/lib/documentos';
import CargaMasiva from '@/paginas/CargaMasiva';
import { fecha } from '@/lib/formato';
import { useSesion } from '@/sesion';
import { arbolActivo, arbolPermitido, pedirArbol, todosLosTipos, type Arbol } from '@/lib/modulos';
import type { Documento } from '@/tipos';

// Valor del selector de módulo para los tipos sin módulo (Contrato, Otro)
const SUELTOS = 'sueltos';

// los datos esenciales para encontrar el documento despues
// (+ 4 que solo usan las Facturas Cliente)
interface Datos {
  numeroDocumento: string;
  rtn: string;
  nombre: string;
  fechaDocumento: string;
  codigoCliente: string;
  vendedor: string;
  tipoVenta: string;
  ordenCompra: string;
}
type Campo = keyof Datos;
const VACIO: Datos = {
  numeroDocumento: '', rtn: '', nombre: '', fechaDocumento: '',
  codigoCliente: '', vendedor: '', tipoVenta: '', ordenCompra: '',
};
const BASICOS: Campo[] = ['numeroDocumento', 'rtn', 'nombre', 'fechaDocumento'];
const DE_FACTURA_CLIENTE: Campo[] = ['codigoCliente', 'vendedor', 'tipoVenta', 'ordenCompra'];
const FACTURA_CLIENTE = 'FAC';
// En Facturas Cliente estos datos SIEMPRE vienen en la factura: no se puede guardar sin ellos.
// (RTN y orden de compra no: el consumidor final no tiene RTN y no todas traen OC)
const OBLIGATORIOS_FACTURA_CLIENTE: { campo: Campo; nombre: string }[] = [
  { campo: 'numeroDocumento', nombre: 'número de factura' },
  { campo: 'fechaDocumento', nombre: 'fecha' },
  { campo: 'codigoCliente', nombre: 'código de cliente' },
  { campo: 'nombre', nombre: 'cliente' },
  { campo: 'vendedor', nombre: 'vendido por' },
  { campo: 'tipoVenta', nombre: 'tipo de venta' },
];

// la vista previa se arma en el navegador, con el archivo que se eligio (todavía no se ha subido)
interface Vista {
  archivo: File;
  datos: ArrayBuffer;
  tipo: string;
}

function CampoForm({ id, etiqueta, leido, obligatorio, children }: {
  id: string; etiqueta: string; leido: boolean; obligatorio?: boolean; children: ReactNode;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>
        {etiqueta}{' '}
        {obligatorio ? (
          <span className="text-destructive" aria-hidden="true">*</span>
        ) : (
          <span className="font-normal text-muted-foreground">(opcional)</span>
        )}
        {obligatorio && <span className="sr-only">(obligatorio)</span>}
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

export default function SubirDocumento() {
  const navegar = useNavigate();
  const [params] = useSearchParams();
  const { departamentos } = useSesion();
  const permitidos = departamentos.filter((d) => d.puedeSubir);

  // valores iniciales: lo que viene en la URL (desde un módulo: ?tipo=FPR; desde una carpeta: ?departamento=&carpeta=)
  const [arbolTodo, setArbolTodo] = useState<Arbol | null>(null); // lo que puedo ver en algún departamento
  const [moduloSel, setModuloSel] = useState(''); // id del módulo, o SUELTOS
  const [tipo, setTipo] = useState(() => params.get('tipo') ?? ''); // código del submódulo
  const [departamentoId, setDepartamentoId] = useState(
    () => params.get('departamento') ?? (permitidos.length === 1 ? permitidos[0]!.id : ''),
  );
  // carpeta: viene en la URL si se sube desde una carpeta; si no, se elige en el formulario
  const [carpetaId, setCarpetaId] = useState(() => params.get('carpeta') ?? '');
  const [rutaCarpeta, setRutaCarpeta] = useState(''); // "2026 › Noviembre › Actas" (para el resumen)

  const [datos, setDatos] = useState<Datos>(VACIO);
  const [leidos, setLeidos] = useState<Set<Campo>>(new Set());
  // campos propios del submódulo (los que configuró el ADMIN): clave -> valor
  const [extra, setExtra] = useState<Record<string, string>>({});
  const [extraLeidos, setExtraLeidos] = useState<Set<string>>(new Set());
  const extraActual = useRef(extra);
  const [vista, setVista] = useState<Vista | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [sugerencia, setSugerencia] = useState<{ tipo: string; motivo: string } | null>(null);
  const [arrastrando, setArrastrando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [confirmar, setConfirmar] = useState(false); // "¿Guardar este documento?"
  // 2 o más archivos, o un ZIP: se pasa a "Subir varios"
  const [varios, setVarios] = useState<File[] | null>(null);
  const lecturaActual = useRef(0); // si eligen otro archivo, se ignora la lectura del anterior
  const datosActuales = useRef(datos);

  useEffect(() => {
    datosActuales.current = datos;
  }, [datos]);
  useEffect(() => {
    extraActual.current = extra;
  }, [extra]);

  // Submódulo con el que se leyó el archivo (cada submódulo puede tener su propio lector)
  const tipoLeido = useRef(tipo);

  // Módulos y submódulos activos; si llegó ?tipo=, se elige su módulo
  useEffect(() => {
    let vigente = true;
    pedirArbol()
      .then((a) => {
        if (!vigente) return;
        const activo = arbolActivo(a);
        setArbolTodo(activo);
        const t = params.get('tipo');
        if (t) {
          const m = activo.modulos.find((x) => x.tipos.some((y) => y.codigo === t));
          if (m) setModuloSel(String(m.id));
          else if (activo.sueltos.some((y) => y.codigo === t)) setModuloSel(SUELTOS);
          else setTipo(''); // el tipo de la URL no existe o está inactivo
        }
      })
      .catch(() => vigente && setArbolTodo({ modulos: [], sueltos: [] }));
    return () => {
      vigente = false;
    };
    // solo al abrir la página
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Solo los submódulos que tengo en el departamento elegido ("Otro" siempre)
  const tiposDelDepartamento = permitidos.find((d) => d.id === departamentoId)?.tipoIds;
  const arbol = useMemo(
    () => (arbolTodo ? arbolPermitido(arbolTodo, tiposDelDepartamento) : null),
    [arbolTodo, tiposDelDepartamento],
  );

  const archivo = vista?.archivo ?? null;
  // copia para el visor de PDF (pdf.js puede "consumir" el original) solo cambia si cambia el archivo
  const copiaPdf = useMemo(() => (vista?.tipo === 'application/pdf' ? vista.datos.slice(0) : null), [vista]);
  // Submódulos del módulo elegido
  const moduloElegido = arbol?.modulos.find((m) => String(m.id) === moduloSel) ?? null;
  const submodulos = moduloSel === SUELTOS ? (arbol?.sueltos ?? []) : (moduloElegido?.tipos ?? []);
  const tipoElegido = submodulos.find((t) => t.codigo === tipo) ?? null;
  // Es factura si su módulo o su nombre dicen "factura" (para el aviso del formato del SAR)
  const esFactura = /factura/i.test(moduloElegido?.nombre ?? '') || /factura/i.test(tipoElegido?.nombre ?? '');
  // campos propios del submódulo elegido (Admin -> Módulos -> Campos)
  const camposExtra = tipoElegido?.campos ?? [];

  // Si cambia el submódulo con un archivo ya elegido, se vuelve a leer con SU lector.
  // Lo que llenó el sistema (amarillo, sin tocar) se reemplaza; lo que escribió la persona se respeta.
  useEffect(() => {
    if (!vista || esExcel(vista.tipo) || tipoLeido.current === tipo) return;
    const limpio = { ...datosActuales.current };
    for (const c of leidos) limpio[c] = '';
    datosActuales.current = limpio;
    setDatos(limpio);
    setLeidos(new Set());
    // campos propios: se borra lo que llenó el sistema (el otro submódulo tiene otros campos)
    const extraLimpio = Object.fromEntries(Object.entries(extraActual.current).filter(([k]) => !extraLeidos.has(k)));
    extraActual.current = extraLimpio;
    setExtra(extraLimpio);
    setExtraLeidos(new Set());
    void leer(vista.archivo, tipo);
    // solo cuando cambia el submódulo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tipo]);

  /** Nombre de un submódulo por su código ("FAC" -> "Facturas Cliente") */
  function nombreDeTipo(codigo: string): string {
    const todos = [...(arbol?.modulos.flatMap((m) => m.tipos) ?? []), ...(arbol?.sueltos ?? [])];
    return todos.find((t) => t.codigo === codigo)?.nombre ?? codigo;
  }

  /** "Cambiar a …": elige el submódulo sugerido (y se vuelve a leer con su lector) */
  function usarSugerencia() {
    if (!sugerencia || !arbol) return;
    const m = arbol.modulos.find((x) => x.tipos.some((t) => t.codigo === sugerencia.tipo));
    setModuloSel(m ? String(m.id) : SUELTOS);
    setTipo(sugerencia.tipo);
  }

  function elegirModulo(valor: string) {
    setModuloSel(valor);
    const lista = valor === SUELTOS ? (arbol?.sueltos ?? []) : (arbol?.modulos.find((m) => String(m.id) === valor)?.tipos ?? []);
    setTipo(lista.length === 1 ? lista[0]!.codigo : ''); // con un solo submódulo, se elige solo
  }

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

  /**
   * Lee el archivo en el servidor y llena SOLO los campos que estén vacíos.
   * Le dice al servidor el submódulo: "Facturas Cliente" tiene un lector exacto.
   */
  async function leer(f: File, codigo: string) {
    tipoLeido.current = codigo;
    const turno = ++lecturaActual.current;
    setLeyendo(true);
    try {
      const cuerpo = new FormData();
      cuerpo.append('archivo', f);
      const ruta = `/documentos/leer${codigo ? `?tipo=${encodeURIComponent(codigo)}` : ''}`;
      const r = await api<{
        campos: Partial<Record<Campo, string>>;
        datos?: Record<string, string>; // campos propios del submódulo que encontró
        advertencias: string[];
        sugerencia?: { tipo: string; motivo: string };
      }>(ruta, {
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
      // campos propios: igual, solo se llenan los vacíos
      const extraNuevo = { ...extraActual.current };
      const extraLlenados = new Set<string>();
      for (const [clave, valor] of Object.entries(r.datos ?? {})) {
        if (valor && !extraNuevo[clave]) {
          extraNuevo[clave] = valor;
          extraLlenados.add(clave);
        }
      }
      extraActual.current = extraNuevo;
      setExtra(extraNuevo);
      setExtraLeidos(extraLlenados);
      r.advertencias.forEach((a) => toast.warning(a));
      // si la persona no habia elegido submadulo, se preselecciona el sugerido
      // (el servidor ya leyo con ese lector: no se vuelve a leer)
      // solo se sugiere un submódulo que la persona puede usar en este departamento
      const s = r.sugerencia && arbol && todosLosTipos(arbol).some((t) => t.codigo === r.sugerencia!.tipo) ? r.sugerencia : null;
      setSugerencia(s);
      if (s && !codigo) {
        const m = arbol?.modulos.find((x) => x.tipos.some((t) => t.codigo === s.tipo));
        const suelto = arbol?.sueltos.some((t) => t.codigo === s.tipo);
        if (m || suelto) {
          tipoLeido.current = s.tipo;
          setModuloSel(m ? String(m.id) : SUELTOS);
          setTipo(s.tipo);
        }
      }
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
    setExtra({});
    extraActual.current = {};
    setExtraLeidos(new Set());
    setSugerencia(null);
    setVista({ archivo: f, datos: await f.arrayBuffer(), tipo: mime });
    if (!esExcel(mime)) void leer(f, tipo); // los excel no se leen: ya traen sus datos
  }

  function quitar() {
    lecturaActual.current++;
    setSugerencia(null);
    setVista(null);
    setLeyendo(false);
    setDatos(VACIO);
    setLeidos(new Set());
    setExtra({});
    extraActual.current = {};
    setExtraLeidos(new Set());
  }

  /** Uno solo: el formulario de siempre (con vista previa y lectura). Varios o un ZIP: "Subir varios" */
  function recibir(lista: FileList | null) {
    const archivos = Array.from(lista ?? []);
    if (archivos.length === 0) return;
    if (archivos.length === 1 && !esZip(archivos[0]!)) void elegir(archivos[0]);
    else setVarios(archivos);
  }

  function alSoltar(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setArrastrando(false);
    recibir(e.dataTransfer.files);
  }

  /** Paso 1: validar y mostrar el resumen para confirmar */
  function revisar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (!departamentoId) return setError('Elige el departamento.');
    if (!tipoElegido) return setError('Elige el módulo y el submódulo.');
    if (tipo === FACTURA_CLIENTE) {
      const faltan = OBLIGATORIOS_FACTURA_CLIENTE.filter((o) => !datos[o.campo].trim()).map((o) => o.nombre);
      if (faltan.length > 0) return setError(`Faltan datos obligatorios: ${faltan.join(', ')}.`);
    }
    const faltanExtra = camposExtra.filter((c) => c.obligatorio && !(extra[c.clave] ?? '').trim()).map((c) => c.etiqueta);
    if (faltanExtra.length > 0) return setError(`Faltan datos obligatorios: ${faltanExtra.join(', ')}.`);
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
    for (const [clave, valor] of Object.entries(datos) as [Campo, string][]) {
      // los datos de factura de cliente solo se mandan si es Facturas Cliente
      if (DE_FACTURA_CLIENTE.includes(clave) && tipo !== FACTURA_CLIENTE) continue;
      if (valor.trim()) cuerpo.append(clave, valor.trim()); // los vacios no se mandan
    }
    // campos propios: solo los del submódulo elegido y con valor
    const datosExtra = Object.fromEntries(
      camposExtra.map((c) => [c.clave, (extra[c.clave] ?? '').trim()]).filter(([, v]) => v),
    );
    if (Object.keys(datosExtra).length > 0) cuerpo.append('datos', JSON.stringify(datosExtra));
    cuerpo.append('archivo', archivo);

    setEnviando(true);
    try {
      const doc = await api<Documento>('/documentos', { method: 'POST', body: cuerpo });
        toast.success(
        doc.estadoAprobacion === 'PENDIENTE'
          ? `${esFactura ? 'Factura guardada' : 'Documento guardado'}. Queda por aprobar hasta que tu jefe lo revise.`
          : esFactura ? 'Factura guardada.' : 'Documento guardado.',
      );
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
  const nombreTipo = tipoElegido
    ? `${moduloElegido ? `${moduloElegido.nombre} › ` : ''}${tipoElegido.nombre}`
    : '';
  const esFacturaCliente = tipo === FACTURA_CLIENTE;
  // solo los 4 básicos cuentan como "vacíos" (la orden de compra puede no existir)
  const vacios = [...BASICOS, ...(esFacturaCliente ? (['codigoCliente'] as Campo[]) : [])].filter((c) => !datos[c].trim());
  const avisos: string[] = [];
  if (leidos.size + extraLeidos.size > 0) avisos.push(`${leidos.size + extraLeidos.size} dato(s) los llenó el sistema y no los has corregido: compáralos con la vista previa.`);
  if (!carpetaId) avisos.push('No elegiste carpeta: quedará suelto en la raíz del departamento.');
  if (vacios.length > 0) avisos.push('Hay datos vacíos: sin ellos será más difícil encontrar el documento.');
  if (esFactura && datos.numeroDocumento && !/^\d{3}-\d{3}-\d{2}-\d{8}$/.test(datos.numeroDocumento.trim())) {
    avisos.push('El número no tiene el formato de factura del SAR (000-000-00-00000000). ¿Es realmente una factura?');
  }
  const RESUMEN: { etiqueta: string; valor: string }[] = [
    { etiqueta: 'Tipo', valor: nombreTipo },
    { etiqueta: 'Departamento', valor: nombreDepartamento },
    { etiqueta: 'Carpeta', valor: carpetaId ? rutaCarpeta || 'la carpeta elegida' : '' },
    { etiqueta: 'Archivo', valor: archivo?.name ?? '' },
    { etiqueta: esFactura ? 'Número de factura' : 'Número', valor: datos.numeroDocumento.trim() },
    { etiqueta: 'RTN', valor: datos.rtn.trim() },
    { etiqueta: esFacturaCliente ? 'Cliente' : esFactura ? 'Cliente o proveedor' : 'Persona o empresa', valor: datos.nombre.trim() },
    { etiqueta: 'Fecha', valor: datos.fechaDocumento ? fecha(datos.fechaDocumento) : '' },
    ...(esFacturaCliente
      ? [
          { etiqueta: 'Código de cliente', valor: datos.codigoCliente.trim() },
          { etiqueta: 'Vendido por', valor: datos.vendedor.trim() },
          { etiqueta: 'Tipo de venta', valor: datos.tipoVenta.trim() },
          { etiqueta: 'Orden de compra', valor: datos.ordenCompra.trim() },
        ]
      : []),
    ...camposExtra.map((c) => {
      const v = (extra[c.clave] ?? '').trim();
      return { etiqueta: c.etiqueta, valor: c.tipo === 'fecha' && v ? fecha(v) : v };
    }),
  ];

  // varios archivos o un ZIP: la pantalla de "Subir varios", con el mismo destino ya elegido
  if (varios) {
    return (
      <CargaMasiva
        iniciales={varios}
        departamentoInicial={departamentoId}
        carpetaInicial={carpetaId}
        alVolver={() => setVarios(null)}
      />
    );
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
      {/* ---- Título ---- */}
      <div>
        <Button variant="link" className="h-auto px-0" onClick={() => navegar(-1)}>
          <ArrowLeft aria-hidden="true" />
          Volver
        </Button>
        <h1 className="font-display text-4xl font-bold">Subir documento</h1>
        <p className="text-muted-foreground">
          Elige el módulo, adjunta el archivo y el sistema intentará leer el número, el RTN, el nombre y la fecha.
        </p>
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
                arrastrando && 'border-primary bg-marca-suave',
              )}
            >
              <Upload className="size-10 text-primary" aria-hidden="true" />
              <span className="font-semibold">Arrastra {esFactura ? 'la factura' : 'el documento'} aquí</span>
              <span className="text-sm text-muted-foreground">
                o haz clic para elegirlo · PDF, imagen o Excel · máx. {MAX_MB} MB
              </span>
              <span className="text-xs text-muted-foreground">
                ¿Son varios? Arrástralos todos juntos o un <strong>.zip</strong>: se suben de una vez.
              </span>
            </label>
          ) : (
            <Card className="gap-0 overflow-hidden py-0">
              {/* Barra con el nombre del archivo */}
              <div className="flex items-center gap-3 border-b p-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-md bg-marca-suave text-primary">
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
            multiple
            accept={EXTENSIONES_CON_ZIP}
            className="sr-only"
            onChange={(e) => {
              recibir(e.target.files);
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
                <Select
                  value={departamentoId}
                  onValueChange={(v) => {
                    setDepartamentoId(v);
                    // si el submódulo elegido no existe en el otro departamento, se vuelve a elegir
                    const nuevo = arbolTodo ? arbolPermitido(arbolTodo, permitidos.find((d) => d.id === v)?.tipoIds) : null;
                    if (tipo && !(nuevo && todosLosTipos(nuevo).some((t) => t.codigo === tipo))) {
                      setTipo('');
                      setModuloSel('');
                    }
                    // las carpetas son de cada departamento: al cambiarlo, se vuelve a elegir
                    setCarpetaId('');
                    setRutaCarpeta('');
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
                <Label htmlFor="modulo">Módulo</Label>
                <Select value={moduloSel} onValueChange={elegirModulo} disabled={!arbol}>
                  <SelectTrigger id="modulo" className="h-11 w-full">
                    <SelectValue placeholder={arbol ? 'Elige…' : 'Cargando…'} />
                  </SelectTrigger>
                  <SelectContent>
                    {arbol?.modulos.map((m) => (
                      <SelectItem key={m.id} value={String(m.id)}>{m.nombre}</SelectItem>
                    ))}
                    {arbol && arbol.sueltos.length > 0 && <SelectItem value={SUELTOS}>Otros (sin módulo)</SelectItem>}
                  </SelectContent>
                </Select>
              </div>
              {moduloSel && submodulos.length > 1 && (
                <div className="grid gap-2">
                  <Label htmlFor="tipo">Submódulo</Label>
                  <Select value={tipo} onValueChange={setTipo}>
                    <SelectTrigger id="tipo" className="h-11 w-full">
                      <SelectValue placeholder="Elige…" />
                    </SelectTrigger>
                    <SelectContent>
                      {submodulos.map((t) => (
                        <SelectItem key={t.codigo} value={t.codigo}>{t.nombre}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              {sugerencia && vista && !leyendo && (
                tipo === sugerencia.tipo ? (
                  <p className="flex gap-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
                    <Sparkles className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    <span>
                      Detectado como <strong>{nombreDeTipo(sugerencia.tipo)}</strong>: {sugerencia.motivo}. Revisa que
                      sea correcto.
                    </span>
                  </p>
                ) : (
                  <div className="flex flex-col gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                    <span className="flex gap-2">
                      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                      <span>
                        Este archivo parece <strong>{nombreDeTipo(sugerencia.tipo)}</strong> ({sugerencia.motivo}).
                      </span>
                    </span>
                    <Button type="button" size="sm" variant="outline" className="w-fit" onClick={usarSugerencia}>
                      Cambiar a {nombreDeTipo(sugerencia.tipo)}
                    </Button>
                  </div>
                )
              )}
            </div>

            <fieldset className="grid gap-4">
              <legend className="mb-3 font-display text-xl font-bold">Datos para encontrarlo</legend>
              <CampoForm
                id="numeroDocumento"
                etiqueta={esFactura ? 'Número de factura' : 'Número del documento'}
                leido={leidos.has('numeroDocumento')}
                obligatorio={esFacturaCliente}
              >
                <Input
                  {...campo('numeroDocumento')}
                  maxLength={50}
                  placeholder={esFactura ? '000-001-01-00000001' : 'OC-2026-15 · PAG-2026-08'}
                />
              </CampoForm>
              <CampoForm id="rtn" etiqueta="RTN" leido={leidos.has('rtn')}>
                <Input {...campo('rtn')} inputMode="numeric" maxLength={16} pattern="[0-9 \-]{14,16}"
                  title="14 dígitos (se aceptan guiones)" placeholder="14 dígitos" />
              </CampoForm>
              <CampoForm
                id="nombre"
                etiqueta={esFacturaCliente ? 'Cliente' : esFactura ? 'Cliente o proveedor' : 'Persona o empresa'}
                leido={leidos.has('nombre')}
                obligatorio={esFacturaCliente}
              >
                <Input {...campo('nombre')} minLength={2} maxLength={150} />
              </CampoForm>
              <CampoForm
                id="fechaDocumento"
                etiqueta={esFactura ? 'Fecha de emisión' : 'Fecha del documento'}
                leido={leidos.has('fechaDocumento')}
                obligatorio={esFacturaCliente}
              >
                <Input {...campo('fechaDocumento')} type="date" max={hoy()} />
              </CampoForm>

              {/* Solo Facturas Cliente */}
              {esFacturaCliente && (
                <>
                  <CampoForm id="codigoCliente" etiqueta="Código de cliente" leido={leidos.has('codigoCliente')} obligatorio>
                    <Input {...campo('codigoCliente')} maxLength={30} />
                  </CampoForm>
                  <CampoForm id="vendedor" etiqueta="Vendido por" leido={leidos.has('vendedor')} obligatorio>
                    <Input {...campo('vendedor')} minLength={2} maxLength={100} />
                  </CampoForm>
                  <CampoForm id="tipoVenta" etiqueta="Tipo de venta" leido={leidos.has('tipoVenta')} obligatorio>
                    <Input {...campo('tipoVenta')} minLength={2} maxLength={40} placeholder="Contado, crédito…" />
                  </CampoForm>
                  <CampoForm id="ordenCompra" etiqueta="Orden de compra" leido={leidos.has('ordenCompra')}>
                    <Input {...campo('ordenCompra')} maxLength={50} placeholder="Solo si la factura la trae" />
                  </CampoForm>
                </>
              )}

              {/* Campos propios del submódulo (los configura el ADMIN) */}
              {camposExtra.map((c) => {
                const id = `extra-${c.clave}`;
                const leido = extraLeidos.has(c.clave);
                return (
                  <CampoForm key={c.clave} id={id} etiqueta={c.etiqueta} leido={leido} obligatorio={c.obligatorio}>
                    <Input
                      id={id}
                      value={extra[c.clave] ?? ''}
                      className={cn('h-11', leido && 'border-amber-400 bg-amber-50')}
                      {...(c.tipo === 'fecha'
                        ? { type: 'date' }
                        : c.tipo === 'numero'
                          ? { inputMode: 'decimal' as const, placeholder: '0.00' }
                          : c.tipo === 'rtn'
                            ? { inputMode: 'numeric' as const, maxLength: 16, placeholder: '14 dígitos' }
                            : { maxLength: 200 })}
                      onChange={(e) => {
                        const valor = e.target.value;
                        setExtra((x) => ({ ...x, [c.clave]: valor }));
                        setExtraLeidos((s) => {
                          const nuevo = new Set(s);
                          nuevo.delete(c.clave);
                          return nuevo;
                        });
                      }}
                    />
                  </CampoForm>
                );
              })}
            </fieldset>

            <p className="rounded-lg border border-[#f0d9a8] bg-[#fff8ec] p-3 text-sm text-[#6b4a0d]">
              Lo que está en amarillo lo leyó el sistema. Compáralo con la vista previa y corrígelo si hace falta.
            </p>

            <div className="flex flex-wrap justify-end gap-3 border-t pt-6">
              <Button type="button" variant="outline" size="lg" onClick={() => navegar(-1)}>
                Cancelar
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