import { useEffect, useState, type FormEvent } from 'react';
import { ScanText } from 'lucide-react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { api, ErrorApi } from '@/api';

// Solo ADMIN: etiquetas extra con las que se leen TODOS los documentos.
// El backend lo vuelve a revisar (@Roles('ADMIN')) y valida cada lista.

interface Etiquetas {
  nombre: string[];
  numero: string[];
  fecha: string[];
}
type Lista = keyof Etiquetas;

const MAX = 30;

const SECCIONES: { lista: Lista; titulo: string; ayuda: string; ejemplo: string; siempre: string }[] = [
  {
    lista: 'nombre',
    titulo: 'Persona o empresa',
    ayuda: 'Lo que va ANTES del nombre en el papel. El valor se corta en la primera coma o en un RTN.',
    ejemplo: 'Arrendador, Solicitante, Entre las partes, A favor de',
    siempre: 'Cliente, Proveedor, Razón social, Nombre, Beneficiario, Páguese a, Recibido de, Señores',
  },
  {
    lista: 'numero',
    titulo: 'Número del documento',
    ayuda: 'Lo que va antes del número. Se toma el primer código que tenga al menos un dígito.',
    ejemplo: 'Expediente, Folio, Contrato No.',
    siempre: 'Factura, Orden de compra, Recibo, Cheque, Cotización, Contrato, Acta, Referencia, No., N°',
  },
  {
    lista: 'fecha',
    titulo: 'Fecha del documento',
    ayuda: 'Lo que va antes de la fecha (dd/mm/aaaa o aaaa-mm-dd).',
    ejemplo: 'Fecha de firma, Recibido el',
    siempre: 'Fecha, Fecha de emisión, Emisión',
  },
];

const aTexto = (l: string[]) => l.join(', ');
const aLista = (t: string) =>
  [...new Set(t.split(/[,\n]/).map((x) => x.trim()).filter(Boolean))];

export default function AdminLectura() {
  const [textos, setTextos] = useState<Record<Lista, string> | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let vigente = true;
    api<Etiquetas>('/lectura/etiquetas')
      .then((e) => vigente && setTextos({ nombre: aTexto(e.nombre), numero: aTexto(e.numero), fecha: aTexto(e.fecha) }))
      .catch((e: unknown) => vigente && setErrorCarga(e instanceof ErrorApi ? e.message : 'No se pudo cargar.'));
    return () => {
      vigente = false;
    };
  }, []);

  async function guardar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!textos) return;
    const cuerpo: Etiquetas = { nombre: aLista(textos.nombre), numero: aLista(textos.numero), fecha: aLista(textos.fecha) };
    const larga = SECCIONES.find((s) => cuerpo[s.lista].length > MAX);
    if (larga) return toast.error(`${larga.titulo}: máximo ${MAX} etiquetas.`);
    const corta = SECCIONES.find((s) => cuerpo[s.lista].some((x) => x.length < 2 || x.length > 60));
    if (corta) return toast.error(`${corta.titulo}: cada etiqueta debe tener de 2 a 60 letras.`);

    setGuardando(true);
    try {
      const g = await api<Etiquetas>('/lectura/etiquetas', { method: 'PUT', body: JSON.stringify(cuerpo) });
      setTextos({ nombre: aTexto(g.nombre), numero: aTexto(g.numero), fecha: aTexto(g.fecha) });
      toast.success('Guardado. Los documentos que se lean desde ahora usan estas etiquetas.');
    } catch (err) {
      toast.error(err instanceof ErrorApi ? err.message : 'No se pudo guardar.');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="flex items-center gap-3 font-display text-4xl font-bold">
          <ScanText className="size-8 text-primary" aria-hidden="true" />
          Lectura de documentos
        </h1>
        <p className="text-muted-foreground">
          Cómo encuentra el sistema el nombre, el número y la fecha en <strong>todos</strong> los documentos. Escribe
          las etiquetas tal como aparecen en el papel, separadas por comas. No importan tildes ni mayúsculas.
        </p>
      </div>

      {errorCarga && (
        <Alert variant="destructive">
          <AlertDescription>{errorCarga}</AlertDescription>
        </Alert>
      )}

      {!textos && !errorCarga && <Skeleton className="h-96 w-full" />}

      {textos && (
        <form onSubmit={(e) => void guardar(e)} className="flex flex-col gap-4">
          {SECCIONES.map((s) => (
            <Card key={s.lista} className="gap-3">
              <CardHeader>
                <CardTitle className="text-base">{s.titulo}</CardTitle>
                <CardDescription>{s.ayuda}</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-2">
                <Label htmlFor={`et-${s.lista}`}>Etiquetas extra</Label>
                <textarea
                  id={`et-${s.lista}`}
                  rows={2}
                  value={textos[s.lista]}
                  placeholder={s.ejemplo}
                  onChange={(e) => {
                    const valor = e.target.value;
                    setTextos((t) => (t ? { ...t, [s.lista]: valor } : t));
                  }}
                  className="w-full resize-y rounded-md border border-input bg-white/80 px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                />
                <p className="text-xs text-muted-foreground">
                  Ya se buscan siempre: {s.siempre}.
                </p>
              </CardContent>
            </Card>
          ))}

          <p className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
            Además, el sistema reconoce solo cualquier empresa que termine en <strong>S.A.</strong>,{' '}
            <strong>S. de R.L.</strong>, <strong>Ltda.</strong> o <strong>Cía.</strong> (prefiere la que tiene un RTN al
            lado) y nunca toma a nuestra propia empresa. Los campos propios de cada tipo (ej. “No. de contrato”) se
            configuran en <strong>Módulos → Campos y reconocimiento</strong>.
          </p>

          <div className="flex justify-end">
            <Button type="submit" size="lg" disabled={guardando}>
              {guardando ? 'Guardando…' : 'Guardar'}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}