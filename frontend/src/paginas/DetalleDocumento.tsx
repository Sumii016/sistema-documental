import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, Check, Clock, Download, FileSpreadsheet, KeyRound, Pencil, Printer, Send, X } from 'lucide-react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import DialogoTexto from '@/componentes/DialogoTexto';
import EditarDocumento from '@/componentes/EditarDocumento';
import EstadoAprobacion from '@/componentes/EstadoAprobacion';
import EstadoLectura from '@/componentes/EstadoLectura';
import Historial from '@/componentes/Historial';
import VisorImagen from '@/componentes/VisorImagen';
import VisorPdf from '@/componentes/VisorPdf';
import { api, apiArchivo, ErrorApi, guardarArchivo } from '@/api';
import { avisarAprobaciones, tamano, VISIBLES } from '@/lib/documentos';
import { fecha, fechaHora } from '@/lib/formato';
import { useSesion } from '@/sesion';
import type { Documento, EstadoEdicion, TipoCampo, TipoDocumento } from '@/tipos';

interface Estado {
  id: string;
  doc: Documento | null;
  error: string | null;
}

interface Archivo {
  id: string;
  datos: ArrayBuffer;
  tipo: string;
}

// ---- Datos de SAP: lo que respondió SAP, mostrado como campos (no como JSON) ----
// orden en que SAP los manda (la base de datos guarda el JSON sin orden); los que no estén aquí van al final
const ORDEN_SAP = ['Tipo documento', 'DocEntry', 'NumeroFacturaSAP', 'FacturaProveedor', 'Proveedor', 'NombreArchivo', 'Extension', 'RutaDestino'];
const posicion = (clave: string) => (ORDEN_SAP.includes(clave) ? ORDEN_SAP.indexOf(clave) : ORDEN_SAP.length);

function ValorSap({ clave, valor }: { clave: string; valor: unknown }): ReactNode {
  if (valor === null || valor === undefined || valor === '') return '—';
  if (clave === 'tamanoBytes' && typeof valor === 'number') return tamano(valor);
  if (typeof valor === 'boolean') return valor ? 'Sí' : 'No';
  if (Array.isArray(valor)) {
    if (valor.length === 0) return '—';
    return (
      <ul className="list-disc space-y-0.5 pl-4">
        {valor.map((v, i) => (
          <li key={i} className="break-words">
            {typeof v === 'object' && v !== null ? <DatosSap datos={v} /> : String(v)}
          </li>
        ))}
      </ul>
    );
  }
  if (typeof valor === 'object') return <DatosSap datos={valor} />;
  return <span className="break-words">{String(valor)}</span>;
}

function DatosSap({ datos }: { datos: unknown }) {
  if (!datos || typeof datos !== 'object') return null;
  const campos = Object.entries(datos as Record<string, unknown>).sort(([a], [b]) => posicion(a) - posicion(b));
  if (campos.length === 0) return null;
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
      {campos.map(([clave, valor]) => (
        <div key={clave} className={Array.isArray(valor) || (typeof valor === 'object' && valor !== null) ? 'sm:col-span-2' : ''}>
          {/* el nombre tal cual lo manda SAP */}
          <dt className="text-xs text-muted-foreground">{clave}</dt>
          <dd className="font-medium">
            <ValorSap clave={clave} valor={valor} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Dato({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{etiqueta}</dt>
      <dd className="font-medium break-words">{children}</dd>
    </div>
  );
}

export default function DetalleDocumento() {
  const { id = '' } = useParams();
  const navegar = useNavigate();
  const { usuario, permisosEn } = useSesion();
  const [estado, setEstado] = useState<Estado | null>(null);
  const [archivo, setArchivo] = useState<Archivo | null>(null);
  const [descargando, setDescargando] = useState(false);
  const [imprimiendo, setImprimiendo] = useState(false);
  const [editando, setEditando] = useState(false);
  // aprobaciones
  const [recarga, setRecarga] = useState(0); // +1 = volver a pedir el documento
  const [edicion, setEdicion] = useState<{ docId: string; version: number; datos: EstadoEdicion } | null>(null);
  const [versionEdicion, setVersionEdicion] = useState(0);
  const [dialogo, setDialogo] = useState<'permiso' | 'rechazo' | null>(null);
  const [ocupado, setOcupado] = useState(false);
  // submódulos con sus campos propios (para mostrar sus nombres)
  const [tiposDef, setTiposDef] = useState<TipoDocumento[]>([]);

  const cargando = estado?.id !== id;
  const doc = cargando ? null : (estado?.doc ?? null);
  const docId = doc?.id;
  const visible = doc ? VISIBLES.includes(doc.mimeType) : false;
  const leyendo = doc?.estadoLectura === 'PENDIENTE' || doc?.estadoLectura === 'PROCESANDO';
  // vino de SAP: no pasa por la lectura; sus datos son lo que respondió SAP
  const deSap = doc?.origen?.fuente === 'SAP' ? doc.origen : null;

  // campos propios de cada submódulo (los configura el ADMIN): solo para sus nombres y formato
  useEffect(() => {
    let vigente = true;
    api<TipoDocumento[]>('/tipos-documento')
      .then((t) => vigente && setTiposDef(t))
      .catch(() => {}); // sin la lista, se ven con su clave interna
    return () => {
      vigente = false;
    };
  }, []);

  // 1. los datos del documento
  useEffect(() => {
    let vigente = true;
    api<Documento>(`/documentos/${id}`)
      .then((d) => vigente && setEstado({ id, doc: d, error: null }))
      .catch((e: unknown) => {
        let mensaje = 'No se pudo cargar el documento.';
        if (e instanceof ErrorApi && (e.estado === 404 || e.estado === 400)) mensaje = 'Ese documento no existe.';
        if (vigente) setEstado({ id, doc: null, error: mensaje });
      });
    return () => {
      vigente = false;
    };
  }, [id, recarga]);

  // 2. el archivo, solo si se puede mostrar en el navegador (PDF o imagen)
  useEffect(() => {
    if (!docId || !visible) return;
    let vigente = true;
    apiArchivo(`/documentos/${docId}/archivo`)
      .then(async (b) => ({ id: docId, datos: await b.arrayBuffer(), tipo: b.type }))
      .then((a) => vigente && setArchivo(a))
      .catch(() => vigente && toast.error('No se pudo mostrar el documento.'));
    return () => {
      vigente = false;
    };
  }, [docId, visible]);

  // 3. mientras se lee automaticamente, se consulta otra vez cada 4 segundos
  useEffect(() => {
    if (!leyendo) return;
    const temporizador = setTimeout(() => {
      api<Documento>(`/documentos/${id}`)
        .then((d) => setEstado({ id, doc: d, error: null }))
        .catch(() => {});
    }, 4000);
    return () => clearTimeout(temporizador);
  }, [leyendo, id, estado]);

  // 4. ¿puedo editar? (directo, con permiso aprobado, o tengo que pedirlo)
  const permisos = doc ? permisosEn(doc.departamentoId) : undefined;
  // en "Datos históricos" no se edita ni se pide permiso de edición
  const puedeSubir = Boolean(permisos?.esJefe || permisos?.puedeSubir) && !permisos?.esHistorico;
  const estadoAprobacion = doc?.estadoAprobacion;
  useEffect(() => {
    if (!docId || !puedeSubir) return;
    let vigente = true;
    api<EstadoEdicion>(`/aprobaciones/documentos/${docId}/edicion`)
      .then((datos) => vigente && setEdicion({ docId, version: versionEdicion, datos }))
      .catch(() => {});
    return () => {
      vigente = false;
    };
  }, [docId, puedeSubir, versionEdicion, estadoAprobacion]);

  async function descargar(d: Documento) {
    setDescargando(true);
    try {
      guardarArchivo(await apiArchivo(`/documentos/${d.id}/descarga`), d.nombreOriginal);
      toast.success('Descarga lista.');
    } catch {
      toast.error('No se pudo descargar el documento.');
    } finally {
      setDescargando(false);
    }
  }

  /**
   * Imprimir = descargar (decision de la empresa): solo con permiso de descarga, y queda en la
   * actividad como DOCUMENTO_DESCARGADO, se pide el archivo por /descarga (que revisa el permiso
   * en el backend) y se imprime desde un marco oculto y el visor de la pagina NO se imprime (print:hidden)
   */
  async function imprimir(d: Documento) {
    setImprimiendo(true);
    try {
      const blob = await apiArchivo(`/documentos/${d.id}/descarga`);
      const url = URL.createObjectURL(blob);
      const marco = document.createElement('iframe');
      marco.style.position = 'fixed';
      marco.style.width = '0';
      marco.style.height = '0';
      marco.style.border = '0';
      marco.src = url;
      marco.onload = () => {
        marco.contentWindow?.focus();
        marco.contentWindow?.print();
        // se limpia despues: el dialogo de impresion ya tiene su copia
        setTimeout(() => {
          marco.remove();
          URL.revokeObjectURL(url);
        }, 60_000);
      };
      document.body.appendChild(marco);
    } catch {
      toast.error('No se pudo preparar la impresión.');
    } finally {
      setImprimiendo(false);
    }
  }

  /** Aprobar, rechazar o reenviar el documento, o pedir permiso para editar */
  async function accion(ruta: string, metodo: 'PATCH' | 'POST', exito: string, cuerpo?: object) {
    setOcupado(true);
    try {
      await api(ruta, { method: metodo, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
      toast.success(exito);
      setDialogo(null);
      setRecarga((r) => r + 1);
      setVersionEdicion((v) => v + 1);
      avisarAprobaciones();
    } catch (err) {
      toast.error(err instanceof ErrorApi ? err.message : 'No se pudo completar la acción.');
    } finally {
      setOcupado(false);
    }
  }

  const puedeDescargar = Boolean(permisos?.puedeDescargar);
  // jefe o con el permiso "Aprobar" en este departamento (ADMIN llega con todo)
  const esJefeAqui = Boolean(permisos?.esJefe || permisos?.puedeAprobar);
  const esMio = Boolean(doc && usuario && doc.subidoPor === usuario.correo);
  const infoEdicion = edicion && edicion.docId === docId ? edicion.datos : null;
  const solicitud = infoEdicion?.solicitud ?? null;
  // corregir datos: directo (jefe, o quien lo subió sin aprobar) o con un permiso aprobado por el jefe
  const puedeEditar = puedeSubir && Boolean(infoEdicion?.edicionDirecta || solicitud?.estado === 'APROBADA');
  const permisoPendiente = puedeSubir && !puedeEditar && solicitud?.estado === 'PENDIENTE';
  const puedePedirPermiso = puedeSubir && infoEdicion !== null && !puedeEditar && !permisoPendiente;
  const archivoListo = archivo && archivo.id === docId ? archivo : null;
  const titulo = doc ? (doc.tipoCodigo === 'FAC' ? 'Factura' : doc.tipo) : '';
  const esFacturaCliente = doc?.tipoCodigo === 'FAC';
  // lo que lee el sistema: todo lo subido a mano, y las facturas de cliente aunque vengan de SAP
  const conLectura = !deSap || esFacturaCliente;
  // campos propios: los definidos en su submódulo + los guardados que ya no están definidos (no se esconden)
  const definicion = tiposDef.find((t) => t.codigo === doc?.tipoCodigo)?.campos ?? [];
  const camposExtra: { clave: string; etiqueta: string; tipo: TipoCampo }[] = [
    ...definicion.map((c) => ({ clave: c.clave, etiqueta: c.etiqueta, tipo: c.tipo })),
    ...Object.keys(doc?.datos ?? {})
      .filter((k) => !definicion.some((c) => c.clave === k))
      .map((k) => ({ clave: k, etiqueta: k.replace(/_/g, ' '), tipo: 'texto' as const })),
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* ---- Título ---- */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Button variant="link" className="h-auto px-0" onClick={() => navegar(-1)}>
            <ArrowLeft aria-hidden="true" />
            Volver
          </Button>
          {cargando ? (
            <Skeleton className="mt-2 h-10 w-80" />
          ) : doc ? (
            <>
              <h1 className="font-display text-4xl font-bold tabular-nums">
                {titulo} {doc.numeroDocumento ?? ''}
              </h1>
              <p className="text-muted-foreground">
                {doc.nombre ?? doc.nombreOriginal}
                {doc.fechaDocumento && ` · ${fecha(doc.fechaDocumento)}`}
              </p>
            </>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {doc && puedeEditar && !editando && (
            <Button size="lg" variant="outline" onClick={() => setEditando(true)}>
              <Pencil aria-hidden="true" />
              Editar datos
            </Button>
          )}
          {doc && permisoPendiente && (
            <Button size="lg" variant="outline" disabled>
              <Clock aria-hidden="true" />
              Permiso solicitado
            </Button>
          )}
          {doc && puedePedirPermiso && (
            <Button size="lg" variant="outline" onClick={() => setDialogo('permiso')}>
              <KeyRound aria-hidden="true" />
              Solicitar edición
            </Button>
          )}
          {doc && puedeDescargar && visible && (
            <Button size="lg" variant="outline" onClick={() => imprimir(doc)} disabled={imprimiendo}>
              <Printer aria-hidden="true" />
              {imprimiendo ? 'Preparando…' : 'Imprimir'}
            </Button>
          )}
          {doc && puedeDescargar && (
            <Button size="lg" onClick={() => descargar(doc)} disabled={descargando}>
              <Download aria-hidden="true" />
              {descargando ? 'Preparando…' : 'Descargar'}
            </Button>
          )}
        </div>
      </div>

      {!cargando && estado?.error && (
        <Alert variant="destructive">
          <AlertDescription>
            {estado.error} <Link to="/buscar" className="underline">Ir a buscar documentos</Link>
          </AlertDescription>
        </Alert>
      )}

      {/* ---- Aprobación del jefe ---- */}
      {doc?.estadoAprobacion === 'PENDIENTE' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-amber-900">
          <p className="text-sm">
            <strong>Por aprobar.</strong> Mientras el jefe del departamento no lo apruebe, solo lo ven él y quien lo subió.
          </p>
          {esJefeAqui && (
            <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={ocupado} onClick={() => setDialogo('rechazo')}>
                <X aria-hidden="true" />
                Rechazar
              </Button>
              <Button
                size="sm"
                disabled={ocupado}
                onClick={() => accion(`/aprobaciones/documentos/${doc.id}/aprobar`, 'PATCH', 'Documento aprobado: ya lo ve todo el departamento.')}
              >
                <Check aria-hidden="true" />
                Aprobar
              </Button>
            </div>
          )}
        </div>
      )}
      {doc?.estadoAprobacion === 'RECHAZADO' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50/90 px-4 py-3 text-red-900">
          <div className="text-sm">
            <p><strong>Rechazado por el jefe.</strong> Motivo: {doc.motivoRechazo}</p>
            {esMio && <p className="mt-1">Corrige los datos con “Editar datos” y vuelve a enviarlo.</p>}
          </div>
          {esMio && (
            <Button
              size="sm"
              disabled={ocupado}
              onClick={() => accion(`/aprobaciones/documentos/${doc.id}/reenviar`, 'POST', 'Enviado otra vez a tu jefe.')}
            >
              <Send aria-hidden="true" />
              Reenviar al jefe
            </Button>
          )}
        </div>
      )}
      {doc && solicitud?.estado === 'RECHAZADA' && !puedeEditar && (
        <div className="rounded-xl border border-red-200 bg-red-50/90 px-4 py-3 text-sm text-red-900">
          <strong>Tu jefe rechazó tu permiso para editar.</strong> Motivo: {solicitud.motivoRechazo}
        </div>
      )}
      {doc && permisoPendiente && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-sm text-amber-900">
          <strong>Pediste permiso para editar.</strong> Tu justificación: “{solicitud?.justificacion}”. Espera a que tu jefe responda.
        </div>
      )}

      {(cargando || doc) && (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          {/* ---- Documento ---- */}
          <Card>
            <CardContent>
              {doc && !visible ? (
                <div className="flex flex-col items-center gap-3 py-16 text-center text-muted-foreground">
                  <FileSpreadsheet className="size-12 text-emerald-700" aria-hidden="true" />
                  <p className="font-medium text-foreground">{doc.nombreOriginal}</p>
                  <p>Los archivos de Excel no se muestran en el navegador.</p>
                  {puedeDescargar ? <p>Descárgalo para abrirlo.</p> : <p>Pide a tu jefe permiso de descarga para abrirlo.</p>}
                </div>
              ) : !archivoListo ? (
                <Skeleton className="aspect-[8.5/11] w-full" />
              ) : archivoListo.tipo === 'application/pdf' ? (
                <VisorPdf datos={archivoListo.datos} />
              ) : (
                <VisorImagen datos={archivoListo.datos} tipo={archivoListo.tipo} />
              )}
            </CardContent>
          </Card>

          {/* ---- Datos (se quedan fijos al bajar por el documento) ---- */}
          <div className="flex flex-col gap-6 lg:sticky lg:top-20">
            {doc && editando ? (
              // el formulario va AQUI, al lado del visor: se edita viendo el documento
              <EditarDocumento
                doc={doc}
                pedirJustificacion={Boolean(infoEdicion?.justificacionObligatoria)}
                aviso={
                  !infoEdicion?.edicionDirecta && solicitud?.estado === 'APROBADA'
                    ? 'Tu jefe aprobó tu permiso: puedes editar este documento una sola vez.'
                    : undefined
                }
                alCerrar={() => setEditando(false)}
                alGuardar={(actualizado) => {
                  setEstado({ id, doc: actualizado, error: null });
                  setEditando(false);
                  setVersionEdicion((v) => v + 1); // el permiso ya se usó
                }}
              />
            ) : (
              <Card>
                <CardHeader className="flex-row items-center justify-between gap-2">
                  <CardTitle className="font-display text-xl">Datos</CardTitle>
                  {doc && (
                    <div className="flex items-center gap-2">
                      <EstadoAprobacion estado={doc.estadoAprobacion} />
                      {conLectura && <EstadoLectura estado={doc.estadoLectura} />}
                    </div>
                  )}
                </CardHeader>
                <CardContent>
                  {doc ? (
                    <dl className="grid gap-4 sm:grid-cols-2">
                      {conLectura && (
                        <>
                          <Dato etiqueta="Número">{doc.numeroDocumento ?? '—'}</Dato>
                          <Dato etiqueta="RTN">{doc.rtn ?? '—'}</Dato>
                          <Dato etiqueta={esFacturaCliente ? 'Cliente' : 'Cliente / proveedor'}>{doc.nombre ?? '—'}</Dato>
                          <Dato etiqueta="Fecha del documento">{doc.fechaDocumento ? fecha(doc.fechaDocumento) : '—'}</Dato>
                          {/* Facturas Cliente (o si ya tiene alguno de estos datos) */}
                          {(esFacturaCliente || doc.codigoCliente || doc.vendedor || doc.tipoVenta || doc.ordenCompra) && (
                            <>
                              <Dato etiqueta="Código de cliente">{doc.codigoCliente ?? '—'}</Dato>
                              <Dato etiqueta="Vendido por">{doc.vendedor ?? '—'}</Dato>
                              <Dato etiqueta="Tipo de venta">{doc.tipoVenta ?? '—'}</Dato>
                              <Dato etiqueta="Orden de compra">{doc.ordenCompra ?? '—'}</Dato>
                            </>
                          )}
                          {/* campos propios del submódulo */}
                          {camposExtra.map((c) => {
                            const valor = doc.datos?.[c.clave];
                            return (
                              <Dato key={c.clave} etiqueta={c.etiqueta}>
                                {valor ? (c.tipo === 'fecha' ? fecha(valor) : valor) : '—'}
                              </Dato>
                            );
                          })}
                        </>
                      )}
                      {deSap && (
                        <>
                          {/* De SAP: en proveedores son los únicos datos; en facturas de cliente, van debajo de lo leído */}
                          <div className="sm:col-span-2">
                            {esFacturaCliente && <p className="mb-3 border-t pt-3 text-sm font-semibold">Datos de SAP</p>}
                            <DatosSap datos={deSap.datos ?? deSap.respuesta} />
                          </div>
                          <Dato etiqueta="Consultado en SAP">
                            {typeof deSap.consultadoEn === 'string' ? fechaHora(deSap.consultadoEn) : '—'}
                          </Dato>
                        </>
                      )}
                      <Dato etiqueta="Tipo">{doc.tipo}</Dato>
                      <Dato etiqueta="Departamento">
                        {doc.departamento}
                        {doc.carpeta && ` › ${doc.carpeta}`}
                      </Dato>
                      <Dato etiqueta="Archivo">
                        {doc.nombreOriginal} <span className="text-muted-foreground">({tamano(doc.tamanoBytes)})</span>
                      </Dato>
                      <Dato etiqueta="Subido por">{doc.subidoPor}</Dato>
                      <Dato etiqueta="Fecha de subida">{fechaHora(doc.subidoEn)}</Dato>
                    </dl>
                  ) : (
                    <Skeleton className="h-40 w-full" />
                  )}
                  {leyendo && conLectura && (
                    <p className="mt-4 text-sm text-amber-800">
                      El sistema está leyendo el documento; los datos aparecerán en unos segundos.
                    </p>
                  )}
                </CardContent>
              </Card>
            )}

            {usuario?.rol === 'ADMIN' && doc && (
              // key: al editar, el historial se vuelve a cargar y muestra el cambio
              <Historial
                key={[doc.numeroDocumento, doc.tipoCodigo, doc.rtn, doc.nombre, doc.fechaDocumento, doc.codigoCliente,
                  doc.vendedor, doc.tipoVenta, doc.ordenCompra, doc.carpeta, doc.estadoAprobacion,
                  JSON.stringify(doc.datos ?? {})].join('|')}
                entidad="documento"
                id={doc.id}
              />
            )}
          </div>
        </div>
      )}

      {/* Pedir permiso para editar (justificación obligatoria) */}
      <DialogoTexto
        key={`permiso-${dialogo === 'permiso'}`}
        abierto={dialogo === 'permiso'}
        titulo="Solicitar permiso para editar"
        descripcion="Tu jefe lo revisará. Si lo aprueba, podrás editar este documento una sola vez."
        etiqueta="¿Qué quieres corregir y por qué?"
        placeholder="Ej.: El RTN del proveedor quedó con un dígito equivocado."
        minimo={10}
        textoBoton="Enviar solicitud"
        ocupado={ocupado}
        alCerrar={() => setDialogo(null)}
        alConfirmar={(justificacion) =>
          doc && void accion('/aprobaciones/solicitudes', 'POST', 'Solicitud enviada a tu jefe.', { documentoId: doc.id, justificacion })
        }
      />

      {/* Rechazar el documento (motivo obligatorio) */}
      <DialogoTexto
        key={`rechazo-${dialogo === 'rechazo'}`}
        abierto={dialogo === 'rechazo'}
        titulo="Rechazar documento"
        descripcion="Quien lo subió verá este motivo y podrá corregirlo."
        etiqueta="Motivo del rechazo"
        placeholder="Ej.: La factura está incompleta, falta la segunda página."
        minimo={5}
        textoBoton="Rechazar"
        peligro
        ocupado={ocupado}
        alCerrar={() => setDialogo(null)}
        alConfirmar={(motivo) =>
          doc && void accion(`/aprobaciones/documentos/${doc.id}/rechazar`, 'PATCH', 'Documento rechazado.', { motivo })
        }
      />
    </div>
  );
}