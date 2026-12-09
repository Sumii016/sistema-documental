import { useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api, ErrorApi } from '@/api';
import type { TipoCampo, TipoDocumento } from '@/tipos';
// Solo ADMIN: los campos propios de un submódulo y sus "pistas" para reconocerlo al leerlo.
// El backend lo vuelve a validar todo (claves, tipos, límites).

const MAX_CAMPOS = 15;
const MAX_PISTAS = 20;

const NOMBRE_TIPO: Record<TipoCampo, string> = {
  texto: 'Texto',
  numero: 'Número',
  fecha: 'Fecha',
  rtn: 'RTN',
};

/** Fila del formulario: "comoAparece" se edita como texto separado por comas */
interface Fila {
  clave: string;
  etiqueta: string;
  tipo: TipoCampo;
  obligatorio: boolean;
  comoAparece: string;
  nueva: boolean; // la clave solo se puede escribir en filas nuevas (los documentos la usan)
}

/** "No. de contrato" -> "no_de_contrato" (para proponer la clave) */
function aClave(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/^(\d)/, 'c_$1')
    .slice(0, 40);
}

const lista = (texto: string) =>
  texto
    .split(/[,\n]/)
    .map((x) => x.trim())
    .filter(Boolean);

export default function ConfigurarCampos({ tipo, alCerrar, alGuardar }: {
  tipo: (TipoDocumento & { id: number }) | null;
  alCerrar: () => void;
  alGuardar: () => void;
}) {
  // estado inicial: se arma cada vez que se abre con otro submódulo (key en el padre)
  const [filas, setFilas] = useState<Fila[]>(() =>
    (tipo?.campos ?? []).map((c) => ({ ...c, comoAparece: c.comoAparece.join(', '), nueva: false })),
  );
  const [pistas, setPistas] = useState(() => (tipo?.pistas ?? []).join(', '));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function cambiar(i: number, cambios: Partial<Fila>) {
    setFilas((fs) =>
      fs.map((f, j) => {
        if (j !== i) return f;
        const nueva = { ...f, ...cambios };
        // en una fila nueva, la clave sigue al nombre mientras nadie la toque
        if (f.nueva && cambios.etiqueta !== undefined && f.clave === aClave(f.etiqueta)) {
          nueva.clave = aClave(cambios.etiqueta);
        }
        return nueva;
      }),
    );
  }

  function mover(i: number, d: -1 | 1) {
    setFilas((fs) => {
      const copia = [...fs];
      [copia[i], copia[i + d]] = [copia[i + d]!, copia[i]!];
      return copia;
    });
  }

  async function guardar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!tipo) return;
    setError(null);
    const listaPistas = lista(pistas);
    if (filas.some((f) => f.etiqueta.trim().length < 2)) return setError('Cada campo necesita un nombre.');
    if (filas.some((f) => !/^[a-z][a-z0-9_]{1,39}$/.test(f.clave))) {
      return setError('La clave solo lleva minúsculas, números y _ (ej. numero_contrato).');
    }
    if (listaPistas.length > MAX_PISTAS) return setError(`Máximo ${MAX_PISTAS} palabras clave.`);

    setGuardando(true);
    try {
      await api(`/tipos-documento/${tipo.id}/configuracion`, {
        method: 'PUT',
        body: JSON.stringify({
          campos: filas.map((f) => ({
            clave: f.clave,
            etiqueta: f.etiqueta.trim(),
            tipo: f.tipo,
            obligatorio: f.obligatorio,
            comoAparece: lista(f.comoAparece).slice(0, 5),
          })),
          pistas: listaPistas,
        }),
      });
      toast.success(`Se guardaron los campos de ${tipo.nombre}.`);
      alGuardar();
    } catch (err) {
      setError(err instanceof ErrorApi ? err.message : 'No se pudo guardar.');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Dialog open={tipo !== null} onOpenChange={(a) => !a && !guardando && alCerrar()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <form onSubmit={(e) => void guardar(e)} className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>Campos de {tipo?.nombre}</DialogTitle>
            <DialogDescription>
              Los datos importantes de este documento, además de número, RTN, nombre y fecha. Al leer el archivo, el
              sistema los busca por cómo aparecen escritos en el papel.
            </DialogDescription>
          </DialogHeader>

          {/* ---- Campos ---- */}
          <div className="flex flex-col gap-3">
            {filas.length === 0 && (
              <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
                Todavía no tiene campos propios.
              </p>
            )}
            {filas.map((f, i) => (
              <fieldset key={i} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[1fr_130px_auto]">
                <legend className="sr-only">Campo {i + 1}</legend>
                <div className="grid gap-1.5">
                  <Label htmlFor={`etiqueta-${i}`}>Nombre</Label>
                  <Input
                    id={`etiqueta-${i}`}
                    value={f.etiqueta}
                    maxLength={60}
                    placeholder="No. de contrato"
                    onChange={(e) => cambiar(i, { etiqueta: e.target.value })}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor={`tipo-${i}`}>Tipo</Label>
                  <Select value={f.tipo} onValueChange={(v) => cambiar(i, { tipo: v as TipoCampo })}>
                    <SelectTrigger id={`tipo-${i}`} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(Object.keys(NOMBRE_TIPO) as TipoCampo[]).map((t) => (
                        <SelectItem key={t} value={t}>{NOMBRE_TIPO[t]}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-end gap-1">
                  <Button type="button" variant="ghost" size="icon" className="size-9" disabled={i === 0} onClick={() => mover(i, -1)} aria-label="Subir campo">
                    <ArrowUp aria-hidden="true" />
                  </Button>
                  <Button type="button" variant="ghost" size="icon" className="size-9" disabled={i === filas.length - 1} onClick={() => mover(i, 1)} aria-label="Bajar campo">
                    <ArrowDown aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-9 text-destructive"
                    onClick={() => setFilas((fs) => fs.filter((_, j) => j !== i))}
                    aria-label={`Quitar ${f.etiqueta || 'campo'}`}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </div>
                <div className="grid gap-1.5 sm:col-span-2">
                  <Label htmlFor={`aparece-${i}`}>
                    Cómo aparece en el papel <span className="font-normal text-muted-foreground">(separado por comas)</span>
                  </Label>
                  <Input
                    id={`aparece-${i}`}
                    value={f.comoAparece}
                    placeholder="Contrato No., No. de contrato"
                    onChange={(e) => cambiar(i, { comoAparece: e.target.value })}
                  />
                </div>
                <div className="flex flex-col justify-end gap-1.5">
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="size-4 accent-[var(--primary)]"
                      checked={f.obligatorio}
                      onChange={(e) => cambiar(i, { obligatorio: e.target.checked })}
                    />
                    Obligatorio
                  </label>
                  <span className="text-xs text-muted-foreground">
                    Clave:{' '}
                    {f.nueva ? (
                      <input
                        aria-label="Clave interna"
                        className="w-36 rounded border px-1 font-mono"
                        value={f.clave}
                        onChange={(e) => cambiar(i, { clave: e.target.value.toLowerCase() })}
                      />
                    ) : (
                      <code>{f.clave}</code>
                    )}
                  </span>
                </div>
              </fieldset>
            ))}
            <Button
              type="button"
              variant="outline"
              disabled={filas.length >= MAX_CAMPOS}
              onClick={() =>
                setFilas((fs) => [...fs, { clave: '', etiqueta: '', tipo: 'texto', obligatorio: false, comoAparece: '', nueva: true }])
              }
            >
              <Plus aria-hidden="true" />
              Agregar campo {filas.length >= MAX_CAMPOS && `(máximo ${MAX_CAMPOS})`}
            </Button>
          </div>

          {/* ---- Pistas ---- */}
          <div className="grid gap-1.5">
            <Label htmlFor="pistas">Palabras clave para reconocerlo</Label>
            <textarea
              id="pistas"
              rows={2}
              value={pistas}
              onChange={(e) => setPistas(e.target.value)}
              placeholder="CONTRATO DE, LAS PARTES, CLÁUSULA"
              className="rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            />
            <p className="text-xs text-muted-foreground">
              Frases que casi siempre trae este documento, separadas por comas. Si un archivo trae al menos 2 (y la
              mitad o más), el sistema sugiere este submódulo. No importan tildes ni mayúsculas.
            </p>
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <DialogFooter>
            <Button type="button" variant="outline" disabled={guardando} onClick={alCerrar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={guardando}>
              {guardando ? 'Guardando…' : 'Guardar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}