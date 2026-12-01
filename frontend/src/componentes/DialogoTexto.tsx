import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';

/**
 * Ventana para escribir un texto obligatorio: el MOTIVO de un rechazo
 * o la JUSTIFICACIÓN de una solicitud de edición.
 * El backend vuelve a revisar el mínimo de caracteres (el navegador se puede saltar).
 */
export default function DialogoTexto({
  abierto, titulo, descripcion, etiqueta, placeholder, minimo, textoBoton, peligro, ocupado, alCerrar, alConfirmar,
}: {
  abierto: boolean;
  titulo: string;
  descripcion?: string;
  etiqueta: string;
  placeholder?: string;
  minimo: number;
  textoBoton: string;
  peligro?: boolean; // botón rojo (rechazar)
  ocupado?: boolean;
  alCerrar: () => void;
  alConfirmar: (texto: string) => void;
}) {
  const [texto, setTexto] = useState('');
  const limpio = texto.trim();
  const faltan = Math.max(0, minimo - limpio.length);

  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (faltan > 0 || ocupado) return;
    alConfirmar(limpio);
  }

  function cerrar() {
    setTexto('');
    alCerrar();
  }

  return (
    <Dialog open={abierto} onOpenChange={(a) => !a && !ocupado && cerrar()}>
      <DialogContent>
        <form onSubmit={enviar} className="grid gap-5">
          <DialogHeader>
            <DialogTitle className="font-display text-xl">{titulo}</DialogTitle>
            {descripcion && <DialogDescription>{descripcion}</DialogDescription>}
          </DialogHeader>

          <div className="grid gap-2">
            <Label htmlFor="dialogo-texto">{etiqueta}</Label>
            <textarea
              id="dialogo-texto"
              required
              rows={4}
              minLength={minimo}
              maxLength={500}
              placeholder={placeholder}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              className="w-full resize-y rounded-md border border-input bg-white/80 px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            />
            <p className={`text-xs ${faltan > 0 ? 'text-muted-foreground' : 'text-emerald-700'}`}>
              {faltan > 0 ? `Mínimo ${minimo} caracteres (faltan ${faltan}).` : `${limpio.length}/500`}
            </p>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={cerrar} disabled={ocupado}>
              Cancelar
            </Button>
            <Button type="submit" variant={peligro ? 'destructive' : 'default'} disabled={faltan > 0 || ocupado}>
              {ocupado ? 'Enviando…' : textoBoton}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}