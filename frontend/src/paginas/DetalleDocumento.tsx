import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, Download, FileSpreadsheet, Pencil, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import EditarDocumento from '@/componentes/EditarDocumento';
import EstadoLectura from '@/componentes/EstadoLectura';
import Historial from '@/componentes/Historial';
import VisorImagen from '@/componentes/VisorImagen';
import VisorPdf from '@/componentes/VisorPdf';
import { api, apiArchivo, ErrorApi, guardarArchivo } from '@/api';
import { tamano, VISIBLES } from '@/lib/documentos';
import { fecha, fechaHora } from '@/lib/formato';
import { useSesion } from '@/sesion';
import type { Documento } from '@/tipos';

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

  const cargando = estado?.id !== id;
  const doc = cargando ? null : (estado?.doc ?? null);
  const docId = doc?.id;
  const visible = doc ? VISIBLES.includes(doc.mimeType) : false;
  const leyendo = doc?.estadoLectura === 'PENDIENTE' || doc?.estadoLectura === 'PROCESANDO';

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
  }, [id]);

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

  const puedeDescargar = doc ? Boolean(permisosEn(doc.departamentoId)?.puedeDescargar) : false;
  // corregir datos: quien puede subir en ese departamento (el backend lo vuelve a revisar)
  const puedeEditar = doc ? Boolean(permisosEn(doc.departamentoId)?.puedeSubir) : false;
  const archivoListo = archivo && archivo.id === docId ? archivo : null;
  const titulo = doc ? (doc.tipoCodigo === 'FAC' ? 'Factura' : doc.tipo) : '';
  const esFacturaCliente = doc?.tipoCodigo === 'FAC';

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
                alCerrar={() => setEditando(false)}
                alGuardar={(actualizado) => {
                  setEstado({ id, doc: actualizado, error: null });
                  setEditando(false);
                }}
              />
            ) : (
              <Card>
                <CardHeader className="flex-row items-center justify-between gap-2">
                  <CardTitle className="font-display text-xl">Datos</CardTitle>
                  {doc && <EstadoLectura estado={doc.estadoLectura} />}
                </CardHeader>
                <CardContent>
                  {doc ? (
                    <dl className="grid gap-4 sm:grid-cols-2">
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
                  {leyendo && (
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
                  doc.vendedor, doc.tipoVenta, doc.ordenCompra, doc.carpeta].join('|')}
                entidad="documento"
                id={doc.id}
              />
            )}
          </div>
        </div>
      )}

    </div>
  );
}