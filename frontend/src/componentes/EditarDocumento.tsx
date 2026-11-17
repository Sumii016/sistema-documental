import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api, ErrorApi } from '@/api';
import { hoy } from '@/lib/documentos';
import { fecha } from '@/lib/formato';
import type { Documento, TipoDocumento } from '@/tipos';

interface Formulario {
  tipo: string;
  numeroDocumento: string;
  rtn: string;
  nombre: string;
  fechaDocumento: string;
  codigoCliente: string;
  vendedor: string;
  tipoVenta: string;
  ordenCompra: string;
}

// facturas cliente: estos datos siempre vienen en la factura (RTN y OC pueden faltar)
const FACTURA_CLIENTE = 'FAC';
const OBLIGATORIOS_FC: { campo: keyof Formulario; nombre: string }[] = [
  { campo: 'numeroDocumento', nombre: 'número' },
  { campo: 'fechaDocumento', nombre: 'fecha' },
  { campo: 'codigoCliente', nombre: 'código de cliente' },
  { campo: 'nombre', nombre: 'cliente' },
  { campo: 'vendedor', nombre: 'vendido por' },
  { campo: 'tipoVenta', nombre: 'tipo de venta' },
];

const ETIQUETAS: Record<keyof Formulario, string> = {
  tipo: 'Tipo',
  numeroDocumento: 'Número',
  rtn: 'RTN',
  nombre: 'Cliente / proveedor',
  fechaDocumento: 'Fecha del documento',
  codigoCliente: 'Código de cliente',
  vendedor: 'Vendido por',
  tipoVenta: 'Tipo de venta',
  ordenCompra: 'Orden de compra',
};

function desde(d: Documento): Formulario {
  return {
    tipo: d.tipoCodigo,
    numeroDocumento: d.numeroDocumento ?? '',
    rtn: d.rtn ?? '',
    nombre: d.nombre ?? '',
    fechaDocumento: d.fechaDocumento ?? '',
    codigoCliente: d.codigoCliente ?? '',
    vendedor: d.vendedor ?? '',
    tipoVenta: d.tipoVenta ?? '',
    ordenCompra: d.ordenCompra ?? '',
  };
}

/**
 * corregir los datos de un documento ya guardado (tipo, numero, RTN, nombre, fecha y, en
 * Facturas Cliente, codigo de cliente, vendedor, tipo de venta y orden de compra)
 * va AL LADO del visor (no en una ventana encima), para comparar con el documento mientras se edita
 * Paso 1: el formulario. Paso 2: "¿Guardar estos cambios?" con lo de antes y lo de despues
 * El archivo NO se cambia: si se subio el archivo equivocado, el jefe lo manda a la papelera y se sube otra vez
 */
export default function EditarDocumento({ doc, alCerrar, alGuardar }: {
  doc: Documento;
  alCerrar: () => void;
  alGuardar: (actualizado: Documento) => void;
}) {
  const [form, setForm] = useState<Formulario>(() => desde(doc));
  const [tipos, setTipos] = useState<TipoDocumento[]>([]);
  const [confirmando, setConfirmando] = useState(false);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    api<TipoDocumento[]>('/tipos-documento')
      .then((t) => setTipos(t.filter((x) => x.activo)))
      .catch(() => setTipos([]));
  }, []);

  const original = desde(doc);
  // solo se envian los campos que cambiaron
  const cambios = (Object.keys(ETIQUETAS) as (keyof Formulario)[]).filter(
    (c) => form[c].trim() !== original[c],
  );
  const nombreTipo = (codigo: string) => tipos.find((t) => t.codigo === codigo)?.nombre ?? codigo;
  const mostrar = (c: keyof Formulario, valor: string) =>
    !valor ? '(vacío)' : c === 'tipo' ? nombreTipo(valor) : c === 'fechaDocumento' ? fecha(valor) : valor;

  function cerrar() {
    setConfirmando(false);
    alCerrar();
  }

  const esFacturaCliente = form.tipo === FACTURA_CLIENTE;

  function revisar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (cambios.length === 0) return cerrar();
    if (esFacturaCliente) {
      const faltan = OBLIGATORIOS_FC.filter((o) => !form[o.campo].trim()).map((o) => o.nombre);
      if (faltan.length > 0) {
        toast.error(`Faltan datos obligatorios de la factura de cliente: ${faltan.join(', ')}.`);
        return;
      }
    }
    setConfirmando(true);
  }

  async function guardar() {
    setGuardando(true);
    try {
      const cuerpo = Object.fromEntries(cambios.map((c) => [c, form[c].trim()]));
      const actualizado = await api<Documento>(`/documentos/${doc.id}`, {
        method: 'PATCH',
        body: JSON.stringify(cuerpo),
      });
      toast.success('Datos actualizados. El cambio queda en el historial.');
      alGuardar(actualizado);
      setConfirmando(false);
    } catch (err) {
      toast.error(err instanceof ErrorApi ? err.message : 'No se pudieron guardar los cambios.');
      setConfirmando(false);
    } finally {
      setGuardando(false);
    }
  }

  const cambiar = (c: keyof Formulario, valor: string) => setForm((f) => ({ ...f, [c]: valor }));

  return (
    <Card className="border-primary/40 ring-2 ring-primary/10">
      <CardHeader>
        <CardTitle className="font-display text-xl">{confirmando ? '¿Guardar estos cambios?' : 'Editar datos'}</CardTitle>
        <CardDescription>
          {confirmando
            ? 'Compáralos con el documento de la izquierda.'
            : 'Corrige lo que no coincide con el documento de la izquierda. El archivo no cambia.'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!confirmando ? (
          <form onSubmit={revisar} className="flex flex-col gap-4">

            <div className="grid gap-2">
              <Label htmlFor="e-tipo">Tipo de documento</Label>
              <Select value={form.tipo} onValueChange={(v) => cambiar('tipo', v)}>
                <SelectTrigger id="e-tipo" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {tipos.length === 0 && <SelectItem value={form.tipo}>{doc.tipo}</SelectItem>}
                  {tipos.map((t) => (
                    <SelectItem key={t.codigo} value={t.codigo}>{t.nombre}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-4">
              <div className="grid gap-2">
                <Label htmlFor="e-numero">Número</Label>
                <Input id="e-numero" value={form.numeroDocumento} maxLength={50}
                  onChange={(e) => cambiar('numeroDocumento', e.target.value)} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="e-rtn">RTN</Label>
                <Input id="e-rtn" value={form.rtn} inputMode="numeric" maxLength={16} pattern="[0-9 \-]{14,16}"
                  title="14 dígitos (se aceptan guiones)" onChange={(e) => cambiar('rtn', e.target.value)} />
              </div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="e-nombre">{esFacturaCliente ? 'Cliente' : 'Cliente / proveedor'}</Label>
              <Input id="e-nombre" value={form.nombre} minLength={2} maxLength={150}
                onChange={(e) => cambiar('nombre', e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="e-fecha">Fecha del documento</Label>
              <Input id="e-fecha" type="date" max={hoy()} value={form.fechaDocumento}
                onChange={(e) => cambiar('fechaDocumento', e.target.value)} />
            </div>

            {/* Solo Facturas Cliente (o si ya tiene alguno de estos datos guardado) */}
            {(esFacturaCliente || original.codigoCliente || original.vendedor || original.tipoVenta || original.ordenCompra) && (
              <div className="grid gap-4 rounded-lg border border-dashed p-3">
                <div className="grid gap-2">
                  <Label htmlFor="e-codigo-cliente">Código de cliente</Label>
                  <Input id="e-codigo-cliente" value={form.codigoCliente} maxLength={30}
                    onChange={(e) => cambiar('codigoCliente', e.target.value)} />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="e-vendedor">Vendido por</Label>
                  <Input id="e-vendedor" value={form.vendedor} minLength={2} maxLength={100}
                    onChange={(e) => cambiar('vendedor', e.target.value)} />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="e-tipo-venta">Tipo de venta</Label>
                  <Input id="e-tipo-venta" value={form.tipoVenta} minLength={2} maxLength={40} placeholder="Contado, crédito…"
                    onChange={(e) => cambiar('tipoVenta', e.target.value)} />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="e-orden-compra">Orden de compra</Label>
                  <Input id="e-orden-compra" value={form.ordenCompra} maxLength={50} placeholder="Solo si la factura la trae"
                    onChange={(e) => cambiar('ordenCompra', e.target.value)} />
                </div>
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
              <Button type="button" variant="outline" onClick={cerrar}>Cancelar</Button>
              <Button type="submit" disabled={cambios.length === 0}>Revisar cambios</Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-col gap-4">
            <ul className="flex flex-col gap-3">
              {cambios.map((c) => (
                <li key={c} className="rounded-lg border p-3 text-sm">
                  <p className="mb-1 text-xs text-muted-foreground">{ETIQUETAS[c]}</p>
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="text-muted-foreground line-through">{mostrar(c, original[c])}</span>
                    <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                    <span className="font-semibold">{mostrar(c, form[c].trim())}</span>
                  </p>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
              <Button type="button" variant="outline" onClick={() => setConfirmando(false)} disabled={guardando}>
                Volver a editar
              </Button>
              <Button type="button" onClick={guardar} disabled={guardando}>
                {guardando ? 'Guardando…' : 'Sí, guardar'}
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}