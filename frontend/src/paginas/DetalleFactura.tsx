import { useEffect, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { ArrowLeft, Download } from 'lucide-react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import VisorImagen from '@/componentes/VisorImagen';
import VisorPdf from '@/componentes/VisorPdf';
import { api, apiArchivo, ErrorApi, guardarArchivo } from '@/api';
import { dinero, fecha, fechaHora, nombreArchivo } from '@/lib/formato';
import { useSesion } from '@/sesion';
import type { FacturaPorCobrar } from '@/tipos';
import HistorialFactura from '@/componentes/HistorialFactura';

interface Estado {
  id: string;
  factura: FacturaPorCobrar | null;
  archivo: { datos: ArrayBuffer; tipo: string } | null;
  error: string | null;
}

function Dato({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{etiqueta}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}

export default function DetalleFactura() {
  const { id = '' } = useParams();
  const { usuario } = useSesion();
  const [estado, setEstado] = useState<Estado | null>(null);
  const [descargando, setDescargando] = useState(false);

  const puedeDescargar = usuario?.rol === 'ADMIN' || usuario?.rol === 'CARGADOR';
  const cargando = estado?.id !== id;

  useEffect(() => {
    let vigente = true;
    // los datos y el documento se piden al mismo tiempo
    Promise.all([
      api<FacturaPorCobrar>(`/facturas-por-cobrar/${id}`),
      apiArchivo(`/facturas-por-cobrar/${id}/archivo`).then(async (b) => ({ datos: await b.arrayBuffer(), tipo: b.type })),
    ])
      .then(([factura, archivo]) => {
        if (vigente) setEstado({ id, factura, archivo, error: null });
      })
      .catch((e: unknown) => {
        let mensaje = 'No se pudo cargar la factura.';
        if (e instanceof ErrorApi && (e.estado === 404 || e.estado === 400)) mensaje = 'Esa factura no existe.';
        if (vigente) setEstado({ id, factura: null, archivo: null, error: mensaje });
      });
    return () => {
      vigente = false;
    };
  }, [id]);

  async function descargar(f: FacturaPorCobrar) {
    setDescargando(true);
    try {
      const archivo = await apiArchivo(`/facturas-por-cobrar/${f.id}/descarga`);
      guardarArchivo(archivo, nombreArchivo(f.numeroFactura, archivo.type));
      toast.success('Descarga lista.');
    } catch {
      toast.error('No se pudo descargar el documento.');
    } finally {
      setDescargando(false);
    }
  }

  const f = estado?.factura;

  return (
    <div className="flex flex-col gap-6">
      {/* ---- Título ---- */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Button asChild variant="link" className="h-auto px-0">
            <Link to="/">
              <ArrowLeft aria-hidden="true" />
              Volver a facturas
            </Link>
          </Button>
          {cargando ? (
            <Skeleton className="mt-2 h-10 w-80" />
          ) : f ? (
            <>
              <h1 className="font-display text-4xl font-bold tabular-nums">Factura {f.numeroFactura}</h1>
              <p className="text-muted-foreground">{f.clienteNombre} · emitida el {fecha(f.fechaEmision)}</p>
            </>
          ) : null}
        </div>
        {f && puedeDescargar && (
          <Button size="lg" onClick={() => descargar(f)} disabled={descargando}>
            <Download aria-hidden="true" />
            {descargando ? 'Preparando…' : 'Descargar'}
          </Button>
        )}
      </div>

      {!cargando && estado?.error && (
        <Alert variant="destructive">
          <AlertDescription>{estado.error}</AlertDescription>
        </Alert>
      )}

      {(cargando || f) && (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          {/* ---- Documento ---- */}
          <Card>
            <CardContent>
              {cargando || !estado?.archivo ? (
                <Skeleton className="aspect-[8.5/11] w-full" />
              ) : estado.archivo.tipo === 'application/pdf' ? (
                <VisorPdf datos={estado.archivo.datos} />
              ) : (
                <VisorImagen datos={estado.archivo.datos} tipo={estado.archivo.tipo} />
              )}
            </CardContent>
          </Card>

          {/* ---- Datos ---- */}
          <div className="flex flex-col gap-6">
            <Card>
              <CardHeader>
                <CardTitle className="font-display text-xl">Datos de la factura</CardTitle>
              </CardHeader>
              <CardContent>
                {f ? (
                  <dl className="grid gap-4 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <Dato etiqueta="CAI"><span className="break-all">{f.cai}</span></Dato>
                    </div>
                    <Dato etiqueta="Vencimiento">{fecha(f.fechaVencimiento)}</Dato>
                    <Dato etiqueta="RTN del cliente">{f.clienteRtn ?? '—'}</Dato>
                    <Dato etiqueta="Vendedor">{f.vendedor}</Dato>
                    <Dato etiqueta="Sucursal">{f.sucursal}</Dato>
                    <Dato etiqueta="Condición de pago">{f.condicionPago}</Dato>
                    <Dato etiqueta="Referencia en Odoo">{f.referenciaOdoo ?? '—'}</Dato>
                    <Dato etiqueta="Subida por">{f.creadoPor}</Dato>
                    <Dato etiqueta="Fecha de subida">{fechaHora(f.creadoEn)}</Dato>
                  </dl>
                ) : (
                  <Skeleton className="h-40 w-full" />
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="font-display text-xl">Montos ({f?.moneda ?? '…'})</CardTitle>
              </CardHeader>
              <CardContent>
                {f ? (
                  <dl className="flex flex-col gap-2 tabular-nums">
                    <div className="flex justify-between"><dt>Subtotal</dt><dd>{dinero(f.subtotal, f.moneda)}</dd></div>
                    <div className="flex justify-between"><dt>ISV 15 %</dt><dd>{dinero(f.isv15, f.moneda)}</dd></div>
                    <div className="flex justify-between"><dt>ISV 18 %</dt><dd>{dinero(f.isv18, f.moneda)}</dd></div>
                    <div className="mt-2 flex justify-between border-t pt-3 text-lg font-bold">
                      <dt>Total</dt><dd>{dinero(f.total, f.moneda)}</dd>
                    </div>
                  </dl>
                ) : (
                  <Skeleton className="h-28 w-full" />
                )}
              </CardContent>
            </Card>
                {usuario?.rol === 'ADMIN' && f && <HistorialFactura id={f.id} />}
          </div>
        </div>
      )}
    </div>
  );
}