import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail } from 'lucide-react';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { ErrorApi } from '@/api';
import { useSesion } from '@/sesion';
import './LoginGlass.css';

// ============================================
// MENSAJES DE ERROR DEL BACKEND
// ============================================

function mensajeDeError(e: unknown): string {
  if (e instanceof ErrorApi) {
    if (e.estado === 401) return 'Correo o contraseña incorrectos.';
    if (e.estado === 429) return 'Demasiados intentos. Espera un minuto e inténtalo de nuevo.';
    if (e.estado === 400) return 'Revisa que el correo esté bien escrito.';
  }
  return 'No se pudo conectar con el sistema. Inténtalo más tarde.';
}

// ============================================
// ONDAS DE LÍNEAS FINAS (decoración del fondo)
// Cada onda es un grupo de líneas curvas casi paralelas.
// ============================================

const LINEAS = 42;

function ondas(base: (i: number) => string) {
  return Array.from({ length: LINEAS }, (_, i) => base(i));
}

// Onda de abajo a la izquierda: sube de izquierda a derecha
const ONDA_IZQUIERDA = ondas(
  (i) =>
    `M -120 ${840 - i * 3} C 260 ${600 - i * 5}, 560 ${960 - i * 3}, 880 ${680 - i * 6} S 1400 ${440 - i * 4}, 1760 ${560 - i * 5}`,
);

// Onda de arriba a la derecha: baja de arriba hacia el centro
const ONDA_DERECHA = ondas(
  (i) =>
    `M 1000 ${-40 + i * 2} C 1180 ${120 + i * 5}, 1320 ${-20 + i * 6}, 1460 ${200 + i * 4} S 1620 ${520 + i * 3}, 1700 ${430 + i * 5}`,
);

function Ondas() {
  return (
    <svg className="lg-ondas" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="lg-onda-a" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#ced2e2" />
          <stop offset="45%" stopColor="#f5c1ca" />
          <stop offset="100%" stopColor="#da1e2b" />
        </linearGradient>
        <linearGradient id="lg-onda-b" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#da1e2b" />
          <stop offset="55%" stopColor="#f5c1ca" />
          <stop offset="100%" stopColor="#ced2e2" />
        </linearGradient>
      </defs>
      <g className="lg-onda lg-onda--izquierda" stroke="url(#lg-onda-a)">
        {ONDA_IZQUIERDA.map((d, i) => <path key={i} d={d} />)}
      </g>
      <g className="lg-onda lg-onda--derecha" stroke="url(#lg-onda-b)">
        {ONDA_DERECHA.map((d, i) => <path key={i} d={d} />)}
      </g>
    </svg>
  );
}

// ============================================
// LOGIN
// ============================================

export default function Login() {
  const { usuario, iniciar } = useSesion();
  const navegar = useNavigate();

  const [correo, setCorreo] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [verContrasena, setVerContrasena] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  // Autenticación original (no cambia)
  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (enviando) return;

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

  if (usuario) return <Navigate to="/" replace />;

  return (
    <main className="login-glass">
      {/* Fondo: ondas de líneas y una franja de color que pasa detrás del cristal */}
      <Ondas />
      <div className="lg-franja" aria-hidden="true" />
      <div className="lg-franja lg-franja--2" aria-hidden="true" />

      {/* Tarjeta de cristal */}
      <div className="lg-tarjeta">
        {/* ===== Izquierda: marca ===== */}
        <section className="lg-marca">

          <div className="lg-marca-texto">
            <p className="lg-marca-sub">Sistema de</p>
            <h2 className="lg-marca-titulo">Gestión Documental</h2>
            <p className="lg-marca-desc">
              Organiza, consulta y protege los documentos de cada departamento en un solo lugar,
              con acceso según los permisos de cada usuario.
            </p>
          </div>

          <p className="lg-marca-pie">DIDEMO · Distribuidora de Motores S.A.</p>
        </section>

        {/* Línea vertical que separa las dos mitades */}
        <div className="lg-divisor" aria-hidden="true" />

        {/* ===== Derecha: formulario ===== */}
        <section className="lg-acceso">
          <h1 className="lg-titulo">Iniciar sesión</h1>

          <form onSubmit={enviar} className="lg-formulario">
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            {/* Correo (la etiqueta no se ve, pero el lector de pantalla la lee) */}
            <div className="lg-campo">
              <label htmlFor="correo" className="sr-only">Correo electrónico</label>
              <Mail className="lg-campo-icono" aria-hidden="true" />
              <input
                id="correo"
                type="email"
                autoComplete="username"
                required
                autoFocus
                placeholder="Correo electrónico"
                value={correo}
                onChange={(e) => setCorreo(e.target.value)}
                disabled={enviando}
              />
            </div>

            {/* Contraseña */}
            <div className="lg-campo">
              <label htmlFor="contrasena" className="sr-only">Contraseña</label>
              <LockKeyhole className="lg-campo-icono" aria-hidden="true" />
              <input
                id="contrasena"
                type={verContrasena ? 'text' : 'password'}
                autoComplete="current-password"
                required
                placeholder="Contraseña"
                value={contrasena}
                onChange={(e) => setContrasena(e.target.value)}
                disabled={enviando}
                className="lg-con-boton"
              />
              <button
                type="button"
                className="lg-ver"
                onClick={() => setVerContrasena((v) => !v)}
                aria-label={verContrasena ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                aria-pressed={verContrasena}
              >
                {verContrasena ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>

            <button type="submit" className="lg-boton" disabled={enviando}>
              {enviando ? (
                <>
                  <span className="lg-girando" aria-hidden="true" />
                  Entrando…
                </>
              ) : (
                <>
                  Entrar
                  <ArrowRight className="size-4" aria-hidden="true" />
                </>
              )}
            </button>
          </form>

          <p className="lg-ayuda">¿Olvidaste tu contraseña? Solicita ayuda al administrador.</p>
        </section>
      </div>
    </main>
  );
}