import { useState, type FormEvent } from 'react';
import { Check, Crown, Eye, EyeOff, KeyRound, Minus, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { api, ErrorApi } from '@/api';
import { contrasenaValida, MAX_CONTRASENA, MIN_CONTRASENA, REGLA_CONTRASENA } from '@/lib/contrasena';
import { useSesion } from '@/sesion';
import { NOMBRE_ROL, type MiDepartamento } from '@/tipos';

// Igual que el backend: ver lib/contrasena.ts
const MIN = MIN_CONTRASENA;
const MAX = MAX_CONTRASENA;

// ============================================================
// Piezas (fuera del componente: no se recrean en cada render)
// ============================================================

function iniciales(nombre: string): string {
  return nombre
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}

/** Qué tan segura es la contraseña (0 a 4). Solo orienta: lo obligatorio es el largo, una letra y un número. */
function fuerza(c: string): { puntos: number; texto: string; color: string } {
  if (!c) return { puntos: 0, texto: '', color: '' };
  let puntos = 0;
  if (c.length >= MIN) puntos++;
  if (c.length >= 16) puntos++;
  if (/[a-z]/.test(c) && /[A-Z]/.test(c)) puntos++;
  if (/\d/.test(c) && /[^A-Za-z0-9]/.test(c)) puntos++;
  if (c.length < MIN) return { puntos: 1, texto: `Muy corta (mínimo ${MIN})`, color: 'bg-rose-500' };
  if (!contrasenaValida(c)) return { puntos: 1, texto: 'Falta una letra o un número', color: 'bg-rose-500' };
  const niveles = [
    { texto: 'Débil', color: 'bg-rose-500' },
    { texto: 'Débil', color: 'bg-rose-500' },
    { texto: 'Aceptable', color: 'bg-amber-500' },
    { texto: 'Buena', color: 'bg-emerald-500' },
    { texto: 'Muy buena', color: 'bg-emerald-600' },
  ];
  return { puntos, ...niveles[puntos]! };
}

function CampoContrasena({ id, etiqueta, valor, alCambiar, autoComplete, ver, alVer }: {
  id: string;
  etiqueta: string;
  valor: string;
  alCambiar: (v: string) => void;
  autoComplete: 'current-password' | 'new-password';
  ver: boolean;
  alVer: () => void;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{etiqueta}</Label>
      <div className="relative">
        <Input
          id={id}
          type={ver ? 'text' : 'password'}
          autoComplete={autoComplete}
          required
          maxLength={MAX}
          className="h-10 pr-10"
          value={valor}
          onChange={(e) => alCambiar(e.target.value)}
        />
        <button
          type="button"
          onClick={alVer}
          aria-label={ver ? 'Ocultar contraseñas' : 'Mostrar contraseñas'}
          aria-pressed={ver}
          className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-md text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          {ver ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
    </div>
  );
}

function Permiso({ si, texto }: { si: boolean; texto: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
        si ? 'bg-emerald-50 text-emerald-700' : 'bg-muted text-muted-foreground line-through'
      }`}
    >
      {si ? <Check className="size-3" aria-hidden="true" /> : <Minus className="size-3" aria-hidden="true" />}
      {texto}
      <span className="sr-only">{si ? ': sí' : ': no'}</span>
    </span>
  );
}

function FilaDepartamento({ d }: { d: MiDepartamento }) {
  return (
    <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
      <span className="flex items-center gap-1.5 font-medium">
        {d.nombre}
        {d.esJefe && <Crown className="size-4 text-amber-600" aria-label="Jefe" />}
      </span>
      {d.esJefe ? (
        <span className="text-sm text-muted-foreground">Jefe · todos los permisos</span>
      ) : (
        <span className="flex flex-wrap gap-1.5">
          <Permiso si={d.puedeSubir} texto="Subir" />
          <Permiso si={d.puedeDescargar} texto="Descargar" />
          <Permiso si={d.puedeCrearCarpetas} texto="Crear carpetas" />
        </span>
      )}
    </li>
  );
}

// ============================================================
// Página
// ============================================================

export default function MiPerfil() {
  const { usuario, departamentos } = useSesion();
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [repetir, setRepetir] = useState('');
  const [ver, setVer] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  if (!usuario) return null;

  const f = fuerza(nueva);
  const noCoinciden = repetir.length > 0 && repetir !== nueva;
  const igualALaActual = nueva.length > 0 && nueva === actual;
  const listo = actual.length > 0 && contrasenaValida(nueva) && nueva === repetir && !igualALaActual;

  async function cambiar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!listo) return;
    setError(null);
    setGuardando(true);
    try {
      await api('/auth/contrasena', { method: 'POST', body: JSON.stringify({ actual, nueva }) });
      toast.success('Contraseña cambiada. Se cerraron tus sesiones en otros equipos.');
      setActual('');
      setNueva('');
      setRepetir('');
      setVer(false);
    } catch (err) {
      setError(
        err instanceof ErrorApi && err.estado === 429
          ? 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.'
          : err instanceof ErrorApi
            ? err.message
            : 'No se pudo cambiar la contraseña. Inténtalo más tarde.',
      );
      setActual(''); // por seguridad, se vuelve a escribir
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-4xl font-bold">Mi perfil</h1>
        <p className="text-muted-foreground">Tus datos, tus departamentos y tu contraseña.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        {/* ---- Columna izquierda: datos y departamentos ---- */}
        <div className="flex flex-col gap-6 lg:col-span-3">
          <Card>
            <CardContent className="flex flex-col gap-5 sm:flex-row sm:items-center">
              <span
                aria-hidden="true"
                className="grid size-16 shrink-0 place-items-center rounded-full bg-marca-suave font-display text-2xl font-bold text-marca-oscuro"
              >
                {iniciales(usuario.nombre)}
              </span>
              <div className="min-w-0">
                <p className="truncate text-xl font-semibold">{usuario.nombre}</p>
                <p className="truncate text-muted-foreground">{usuario.correo}</p>
                <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold">
                  <ShieldCheck className="size-3.5" aria-hidden="true" />
                  {NOMBRE_ROL[usuario.rol]}
                </span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Mis departamentos</CardTitle>
              <CardDescription>
                {usuario.rol === 'ADMIN'
                  ? 'Como administrador ves todos los departamentos.'
                  : 'Los permisos los decide el jefe de cada departamento.'}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {departamentos.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Todavía no perteneces a ningún departamento. Pide al jefe o al administrador que te agregue.
                </p>
              ) : (
                <ul className="flex flex-col divide-y">
                  {departamentos.map((d) => <FilaDepartamento key={d.id} d={d} />)}
                </ul>
              )}
            </CardContent>
          </Card>

          <p className="text-xs text-muted-foreground">
            ¿Tu nombre o correo están mal? Pide al administrador que los corrija.
          </p>
        </div>

        {/* ---- Columna derecha: cambiar contraseña ---- */}
        <Card className="h-fit lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <KeyRound className="size-4 text-muted-foreground" aria-hidden="true" />
              Cambiar mi contraseña
            </CardTitle>
            <CardDescription>Al cambiarla, se cierran tus sesiones abiertas en otros equipos.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={cambiar} className="flex flex-col gap-4">
              {error && (
                <Alert variant="destructive">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              <CampoContrasena
                id="actual"
                etiqueta="Contraseña actual"
                valor={actual}
                alCambiar={setActual}
                autoComplete="current-password"
                ver={ver}
                alVer={() => setVer((v) => !v)}
              />

              <div className="grid gap-2">
                <CampoContrasena
                  id="nueva"
                  etiqueta="Contraseña nueva"
                  valor={nueva}
                  alCambiar={setNueva}
                  autoComplete="new-password"
                  ver={ver}
                  alVer={() => setVer((v) => !v)}
                />
                {/* Medidor de seguridad */}
                {nueva && (
                  <div aria-live="polite">
                    <div className="flex gap-1" aria-hidden="true">
                      {[1, 2, 3, 4].map((n) => (
                        <span key={n} className={`h-1.5 flex-1 rounded-full ${n <= f.puntos ? f.color : 'bg-muted'}`} />
                      ))}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Seguridad: <strong className="text-foreground">{f.texto}</strong>
                    </p>
                  </div>
                )}
                {igualALaActual && <p className="text-xs text-destructive">Debe ser distinta de la actual.</p>}
              </div>

              <div className="grid gap-1.5">
                <CampoContrasena
                  id="repetir"
                  etiqueta="Repite la contraseña nueva"
                  valor={repetir}
                  alCambiar={setRepetir}
                  autoComplete="new-password"
                  ver={ver}
                  alVer={() => setVer((v) => !v)}
                />
                {noCoinciden && <p className="text-xs text-destructive">No coincide con la contraseña nueva.</p>}
              </div>

              <ul className="flex flex-col gap-1 rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">
                <li>• {REGLA_CONTRASENA} Entre más larga, más segura: una frase es fácil de recordar y difícil de adivinar.</li>
                <li>• No uses la misma contraseña de tu correo u otros sistemas.</li>
                <li>• Nadie te la va a pedir, ni el administrador.</li>
              </ul>

              <Button type="submit" disabled={!listo || guardando} className="h-10">
                {guardando ? 'Guardando…' : 'Cambiar contraseña'}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}