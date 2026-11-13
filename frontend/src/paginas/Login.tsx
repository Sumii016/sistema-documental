import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { Eye, EyeOff, LockKeyhole } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ErrorApi } from '@/api';
import { useSesion } from '@/sesion';
import logo from '@/assets/logo-didemo.png';

function mensajeDeError(e: unknown): string {
  if (e instanceof ErrorApi) {
    if (e.estado === 401) return 'Correo o contraseña incorrectos.';
    if (e.estado === 429) return 'Demasiados intentos. Espera un minuto e inténtalo de nuevo.';
    if (e.estado === 400) return 'Revisa que el correo esté bien escrito.';
  }
  return 'No se pudo conectar con el sistema. Inténtalo más tarde.';
}

// ============================================================
// Ilustración: un documento que se escanea y se leen sus datos
// (lo mismo que hace el sistema con el OCR). Sin texto ni datos reales:
// solo rayas que imitan renglones.
// ============================================================

// Renglones que el sistema "reconoce": altura (top), largo (ancho) y cuándo se pintan (retraso).
// El retraso coincide con el momento en que la luz del escáner pasa por esa altura.
const DATOS = [
  { nombre: 'Número', top: '22%', ancho: '62%', retraso: '0.2s' },
  { nombre: 'RTN', top: '38%', ancho: '48%', retraso: '0.75s' },
  { nombre: 'Nombre', top: '52%', ancho: '70%', retraso: '1.25s' },
  { nombre: 'Fecha', top: '66%', ancho: '40%', retraso: '1.75s' },
];

// Fuera del componente: no se vuelve a crear en cada render
function DocumentoEscaneado() {
  return (
    <div aria-hidden="true" className="relative mx-auto h-[300px] w-[230px] select-none">
      {/* Documentos de atrás, flotando */}
      <div className="absolute inset-0 -translate-x-8 translate-y-3 -rotate-[9deg] rounded-xl border border-white/20 bg-white/10 animate-flotar motion-reduce:animate-none" />
      <div
        className="absolute inset-0 translate-x-7 translate-y-1 rotate-[7deg] rounded-xl border border-white/20 bg-white/15 animate-flotar motion-reduce:animate-none"
        style={{ animationDelay: '-3s' }}
      />

      {/* Documento del frente */}
      <div className="absolute inset-0 overflow-hidden rounded-xl bg-white shadow-2xl">
        {/* Encabezado */}
        <div className="absolute left-[8%] top-[7%] h-3 w-10 rounded-sm bg-[#a3111c]" />
        <div className="absolute right-[8%] top-[7%] h-2 w-16 rounded-full bg-[#e5e2dd]" />

        {/* "Texto" del documento */}
        {DATOS.map((d) => (
          <div key={d.nombre} className="absolute left-[8%] h-2 rounded-full bg-[#d6d2cc]" style={{ top: d.top, width: d.ancho }} />
        ))}
        <div className="absolute left-[8%] top-[30%] h-1.5 w-[35%] rounded-full bg-[#ece9e4]" />
        <div className="absolute left-[8%] top-[45%] h-1.5 w-[55%] rounded-full bg-[#ece9e4]" />
        <div className="absolute left-[8%] top-[59%] h-1.5 w-[30%] rounded-full bg-[#ece9e4]" />

        {/* "Tabla" */}
        <div className="absolute inset-x-[8%] top-[77%] flex flex-col gap-2">
          <div className="h-1.5 rounded-full bg-[#ece9e4]" />
          <div className="h-1.5 w-[85%] rounded-full bg-[#ece9e4]" />
          <div className="h-1.5 w-[70%] rounded-full bg-[#ece9e4]" />
        </div>

        {/* El renglón reconocido se pinta de coral cuando pasa la luz */}
        {DATOS.map((d) => (
          <div
            key={d.nombre}
            className="absolute left-[8%] h-2 origin-left rounded-full bg-[#e8453a] animate-resaltar motion-reduce:animate-none"
            style={{ top: d.top, width: d.ancho, animationDelay: d.retraso }}
          />
        ))}

        {/* Luz del escáner: baja de arriba hacia abajo */}
        <div className="absolute inset-0 animate-escanear motion-reduce:hidden">
          <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-b from-transparent to-[#ff6b5e]/25" />
          <div className="absolute inset-x-0 bottom-0 h-0.5 bg-[#ff6b5e] shadow-[0_0_12px_2px_rgba(255,107,94,0.8)]" />
        </div>
      </div>

    </div>
  );
}

export default function Login() {
  const { usuario, iniciar } = useSesion();
  const navegar = useNavigate();
  const [correo, setCorreo] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [verContrasena, setVerContrasena] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  if (usuario) return <Navigate to="/" replace />;

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setEnviando(true);
    try {
      await iniciar(correo, contrasena);
      navegar('/', { replace: true });
    } catch (err) {
      setError(mensajeDeError(err));
      setContrasena('');
      setVerContrasena(false);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <main className="flex min-h-screen flex-col bg-white lg:flex-row">
      {/* ================= Panel rojo (izquierda; arriba en celular) ================= */}
      <section className="fondo-didemo relative isolate flex flex-col justify-between gap-10 overflow-hidden px-8 py-10 text-white animate-degradado motion-reduce:animate-none sm:px-14 lg:min-h-screen lg:w-[52%] lg:py-14">
        {/* Resplandor detrás de la ilustración */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 -z-10 size-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(255,107,94,0.28),transparent)]"
        />

        <p className="text-sm font-semibold uppercase tracking-[3px] text-white/70">Sistema documental</p>

        {/* La ilustración se oculta en celular para no empujar el formulario hacia abajo */}
        <div className="hidden lg:block">
          <DocumentoEscaneado />
        </div>

        <div className="max-w-md">
          <h1 className="font-display text-4xl font-bold italic leading-[1.02] sm:text-5xl">
            Tus documentos en un solo lugar.
          </h1>
          <p className="mt-3 max-w-sm text-base leading-relaxed text-white/75 sm:text-lg">
            Súbelos, búscalos en segundos y descárgalos de forma segura.
          </p>
        </div>
      </section>

      {/* ================= Panel blanco: formulario ================= */}
      <section className="flex flex-1 flex-col px-6 py-10 sm:px-14 lg:py-14">
        <div className="mx-auto flex w-full max-w-[380px] flex-1 flex-col justify-center gap-8">
          <img
            src={logo}
            alt="DIDEMO · Distribuidora de Motores S.A. — Honda"
            className="h-[110px] w-full max-w-[320px] object-contain object-left"
          />

          <div>
            <h2 className="font-display text-3xl font-bold text-[#1f1f1f]">Iniciar sesión</h2>
            <p className="mt-1 text-[#5c5a57]">Ingresa con tu correo y la contraseña que te dio el administrador.</p>
          </div>

          <form onSubmit={enviar} className="flex flex-col gap-4">
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <div className="grid gap-1.5">
              <Label htmlFor="correo">Correo</Label>
              <Input
                id="correo"
                type="email"
                autoComplete="username"
                required
                placeholder="tucorreo@ejemplo.com"
                className="h-11 bg-white"
                value={correo}
                onChange={(e) => setCorreo(e.target.value)}
              />
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="contrasena">Contraseña</Label>
              <div className="relative">
                <Input
                  id="contrasena"
                  type={verContrasena ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  placeholder="Escribe tu contraseña"
                  className="h-11 bg-white pr-11"
                  value={contrasena}
                  onChange={(e) => setContrasena(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setVerContrasena((v) => !v)}
                  aria-label={verContrasena ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  aria-pressed={verContrasena}
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-md text-[#5c5a57] hover:text-[#1f1f1f] focus-visible:outline-2 focus-visible:outline-[#a3111c]"
                >
                  {verContrasena ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              className="mt-2 h-11 bg-[#a3111c] text-base text-white hover:bg-[#7a0d15]"
              disabled={enviando}
            >
              {enviando ? 'Entrando…' : 'Entrar'}
            </Button>

            <p className="text-center text-sm text-[#5c5a57]">
              ¿Olvidaste tu contraseña?{' '}
              <span className="font-medium text-[#1f1f1f]">Pide al administrador que la restablezca.</span>
            </p>
          </form>
        </div>

        <p className="mt-10 flex items-center justify-center gap-2 text-center text-xs text-[#5c5a57]">
          <LockKeyhole className="size-3.5" aria-hidden="true" />
          Acceso solo con usuario autorizado · Cada acción queda registrada
        </p>
      </section>
    </main>
  );
}