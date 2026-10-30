import { useState, type ChangeEvent, type DragEvent, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { ArrowLeft, FileText, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { api, ErrorApi } from '@/api';


const TIPOS_PERMITIDOS = ['application/pdf', 'image/png', 'image/jpeg'];
const MAX_MB = 20;

interface Datos {
  numeroFactura: string;
  cai: string;
  fechaEmision: string;
  fechaVencimiento: string;
  clienteNombre: string;
  clienteRtn: string;
  vendedor: string;
  sucursal: string;
  condicionPago: string;
  referenciaOdoo: string;
  moneda: string;
  subtotal: string;
  isv15: string;
  isv18: string;
}

const INICIAL: Datos = {
  numeroFactura: '', cai: '', fechaEmision: '', fechaVencimiento: '',
  clienteNombre: '', clienteRtn: '', vendedor: '', sucursal: '', condicionPago: '', referenciaOdoo: '',
  moneda: 'HNL', subtotal: '', isv15: '', isv18: '0.00',
};

// se suma en centavos (numeros enteros) para evitar errores como 0.1 + 0.2 = 0.30000000004
function centavos(valor: string): number {
  const n = Number(valor);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

function tamano(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <fieldset className="grid gap-4 sm:grid-cols-2">
      <legend className="mb-3 font-display text-xl font-bold">{titulo}</legend>
      {children}
    </fieldset>
  );
}

function Campo({ id, etiqueta, opcional, ayuda, children }: {
  id: string; etiqueta: string; opcional?: boolean; ayuda?: string; children: ReactNode;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>
        {etiqueta}
        {opcional && <span className="font-normal text-muted-foreground">(opcional)</span>}
      </Label>
      {children}
      {ayuda && <p className="text-xs text-muted-foreground">{ayuda}</p>}
    </div>
  );
}

export default function SubirFactura() {
  const navegar = useNavigate();
  const [datos, setDatos] = useState<Datos>(INICIAL);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [arrastrando, setArrastrando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const totalCentavos = centavos(datos.subtotal) + centavos(datos.isv15) + centavos(datos.isv18);
  const total = (totalCentavos / 100).toFixed(2);
  const simbolo = datos.moneda === 'HNL' ? 'L' : 'USD';

   // devuelve las props de un Input conectado a "datos"
  function campo(nombre: keyof Datos) {
    return {
      id: nombre,
      value: datos[nombre],
      className: 'h-11',
      onChange: (e: ChangeEvent<HTMLInputElement>) => {
        const valor = nombre === 'cai' ? e.target.value.toUpperCase() : e.target.value;
        setDatos((d) => ({ ...d, [nombre]: valor }));
      },
    };
  }

   function elegir(f?: File) {
    setError(null);
    if (!f) return;
    if (!TIPOS_PERMITIDOS.includes(f.type)) {
      setError('Solo se aceptan archivos PDF, PNG o JPEG.');
      return;
    }
    if (f.size > MAX_MB * 1024 * 1024) {
      setError(`El archivo pesa más de ${MAX_MB} MB.`);
      return;
    }
    setArchivo(f);
  }

  function alSoltar(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setArrastrando(false);
    elegir(e.dataTransfer.files[0]);
  }

   async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (!archivo) {
      setError('Adjunta el escaneo de la factura.');
      return;
    }

    // multipart/form-data: los datos + el archivo en un solo envio
    const cuerpo = new FormData();
    for (const [clave, valor] of Object.entries(datos)) {
      if (valor.trim()) cuerpo.append(clave, valor.trim()); // los vacios no se mandan
    }
    cuerpo.append('total', total);
    cuerpo.append('archivo', archivo);

    setEnviando(true);
    try {
      await api('/facturas-por-cobrar', { method: 'POST', body: cuerpo });
      toast.success(`Factura ${datos.numeroFactura} guardada.`);
      navegar('/', { replace: true });
    } catch (err) {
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

   return (
    <div className="flex flex-col gap-6">
      {/* ---- Título ---- */}
      <div>
        <Button asChild variant="link" className="h-auto px-0">
          <Link to="/">
            <ArrowLeft aria-hidden="true" />
            Volver a facturas
          </Link>
        </Button>
        <h1 className="font-display text-4xl font-bold">Subir factura</h1>
        <p className="text-muted-foreground">Adjunta el escaneo y completa los datos tal como aparecen en la factura.</p>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <form onSubmit={enviar} className="grid items-start gap-6 lg:grid-cols-[380px_1fr]">
        {/* ---- Columna del archivo ---- */}
        <div className="flex flex-col gap-4">
          <label
            htmlFor="archivo"
            onDragOver={(e) => {
              e.preventDefault();
              setArrastrando(true);
            }}
            onDragLeave={() => setArrastrando(false)}
            onDrop={alSoltar}
            className={cn(
              'flex cursor-pointer flex-col items-center gap-3 rounded-xl border-2 border-dashed bg-white p-8 text-center transition-colors hover:border-primary',
              arrastrando && 'border-primary bg-[#fbeaeb]',
            )}
          >
            <Upload className="size-10 text-primary" aria-hidden="true" />
            <span className="font-semibold">Arrastra el archivo aquí</span>
            <span className="text-sm text-muted-foreground">o haz clic para elegirlo · PDF, PNG o JPEG · máx. {MAX_MB} MB</span>
            <input
              id="archivo"
              type="file"
              accept="application/pdf,image/png,image/jpeg"
              className="sr-only"
              onChange={(e) => {
                elegir(e.target.files?.[0]);
                e.target.value = ''; // permite volver a elegir el mismo archivo
              }}
            />
          </label>

          {archivo && (
            <Card className="flex-row items-center gap-3 p-4">
              <div className="flex size-12 shrink-0 items-center justify-center rounded-md bg-[#fbeaeb] text-primary">
                <FileText aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{archivo.name}</p>
                <p className="text-sm text-muted-foreground">{tamano(archivo.size)} · listo para subir</p>
              </div>
              <Button type="button" variant="ghost" size="icon" aria-label="Quitar archivo" onClick={() => setArchivo(null)}>
                <X aria-hidden="true" />
              </Button>
            </Card>
          )}

          <div className="rounded-xl border border-[#f0d9a8] bg-[#fff8ec] p-4 text-sm text-[#6b4a0d]">
            <p className="font-semibold">El sistema revisa por ti</p>
            <p>Que el archivo sea realmente un PDF o imagen, y que ni el número ni el mismo escaneo se hayan subido antes.</p>
          </div>
        </div>

        {/* ---- Columna del formulario ---- */}
        <Card>
          <CardContent className="flex flex-col gap-8">
            <Grupo titulo="Factura">
              <Campo id="numeroFactura" etiqueta="Número de factura" ayuda="Formato 000-000-00-00000000">
                <Input {...campo('numeroFactura')} required placeholder="000-001-01-00000001"
                  pattern="[0-9]{3}-[0-9]{3}-[0-9]{2}-[0-9]{8}" title="Formato 000-000-00-00000000" />
              </Campo>
              <Campo id="cai" etiqueta="CAI">
                <Input {...campo('cai')} required placeholder="XXXXXX-XXXXXX-XXXXXX-XXXXXX-XXXXXX-XX"
                  pattern="([0-9A-F]{6}-){5}[0-9A-F]{2}" title="6 grupos separados por guiones (letras A-F y números)" />
              </Campo>
              <Campo id="fechaEmision" etiqueta="Fecha de emisión">
                <Input {...campo('fechaEmision')} type="date" required />
              </Campo>
              <Campo id="fechaVencimiento" etiqueta="Fecha de vencimiento">
                <Input {...campo('fechaVencimiento')} type="date" required min={datos.fechaEmision || undefined} />
              </Campo>
            </Grupo>

            <Grupo titulo="Cliente y venta">
              <Campo id="clienteNombre" etiqueta="Cliente">
                <Input {...campo('clienteNombre')} required minLength={2} maxLength={200} />
              </Campo>
              <Campo id="clienteRtn" etiqueta="RTN" opcional>
                <Input {...campo('clienteRtn')} inputMode="numeric" maxLength={14} pattern="[0-9]{14}"
                  title="14 dígitos, sin guiones" placeholder="14 dígitos" />
              </Campo>
              <Campo id="vendedor" etiqueta="Vendedor">
                <Input {...campo('vendedor')} required minLength={2} maxLength={100} />
              </Campo>
              <Campo id="sucursal" etiqueta="Sucursal">
                <Input {...campo('sucursal')} required minLength={2} maxLength={100} />
              </Campo>
              <Campo id="condicionPago" etiqueta="Condición de pago">
                <Input {...campo('condicionPago')} required minLength={2} maxLength={50} placeholder="Crédito 30 días" />
              </Campo>
              <Campo id="referenciaOdoo" etiqueta="Referencia en Odoo" opcional>
                <Input {...campo('referenciaOdoo')} maxLength={50} placeholder="INV/2026/00000" />
              </Campo>
            </Grupo>

            <Grupo titulo="Montos">
              <Campo id="moneda" etiqueta="Moneda">
                <Select value={datos.moneda} onValueChange={(v) => setDatos((d) => ({ ...d, moneda: v }))}>
                  <SelectTrigger id="moneda" className="h-11 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="HNL">HNL · Lempiras</SelectItem>
                    <SelectItem value="USD">USD · Dólares</SelectItem>
                  </SelectContent>
                </Select>
              </Campo>
              <Campo id="subtotal" etiqueta="Subtotal">
                <Input {...campo('subtotal')} required inputMode="decimal" pattern="[0-9]+([.][0-9]{1,2})?"
                  title="Número con hasta 2 decimales, sin comas" placeholder="0.00" className="h-11 text-right tabular-nums" />
              </Campo>
              <Campo id="isv15" etiqueta="ISV 15 %">
                <Input {...campo('isv15')} required inputMode="decimal" pattern="[0-9]+([.][0-9]{1,2})?"
                  title="Número con hasta 2 decimales, sin comas" placeholder="0.00" className="h-11 text-right tabular-nums" />
              </Campo>
              <Campo id="isv18" etiqueta="ISV 18 %">
                <Input {...campo('isv18')} required inputMode="decimal" pattern="[0-9]+([.][0-9]{1,2})?"
                  title="Número con hasta 2 decimales, sin comas" placeholder="0.00" className="h-11 text-right tabular-nums" />
              </Campo>
              <div className="flex items-center justify-between rounded-lg bg-muted px-4 py-3 sm:col-span-2">
                <span className="font-semibold">Total (calculado)</span>
                <span className="font-display text-2xl font-bold tabular-nums">
                  {simbolo} {Number(total).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </span>
              </div>
            </Grupo>

            <div className="flex flex-wrap justify-end gap-3 border-t pt-6">
              <Button asChild variant="outline" size="lg">
                <Link to="/">Cancelar</Link>
              </Button>
              <Button type="submit" size="lg" disabled={enviando}>
                {enviando ? 'Guardando…' : 'Guardar factura'}
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>
    </div>
  );
}