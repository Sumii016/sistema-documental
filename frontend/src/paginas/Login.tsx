import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import {
  ArrowRight,
  Eye,
  EyeOff,
  FolderOpen,
  LockKeyhole,
  Mail,
  ShieldCheck,
  Users,
} from 'lucide-react';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { ErrorApi } from '@/api';
import { useSesion } from '@/sesion';

import AuroraBackground from '@/componentes/AuroraBackground';
import logo from '@/assets/logo-blanco.png';

import './LoginRojo.css';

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
// PANEL DERECHO
// ============================================

const CARACTERISTICAS = [
  { icono: FolderOpen, titulo: 'Gestión documental', detalle: 'Centraliza y organiza tu información' },
  { icono: Users, titulo: 'Acceso por roles', detalle: 'Permisos seguros y controlados' },
  { icono: ShieldCheck, titulo: 'Información protegida', detalle: 'Resguardo y trazabilidad de documentos' },
];

function PanelInformativo() {
  return (
    <aside className="lr-info">
      <img src={logo} alt="DIDEMO · Distribuidora de Motores S.A." className="lr-info-logo" />

      <h2 className="lr-info-titulo">Sistema de Gestión Documental</h2>
      <div className="lr-info-linea" aria-hidden="true" />

      <p className="lr-info-texto">
        Organiza, gestiona y protege tus documentos en un solo lugar.
      </p>

      <ul className="lr-caracteristicas">
        {CARACTERISTICAS.map(({ icono: Icono, titulo, detalle }) => (
          <li key={titulo}>
            <span className="lr-caracteristica-icono">
              <Icono className="size-5" aria-hidden="true" />
            </span>
            <span>
              <strong>{titulo}</strong>
              <small>{detalle}</small>
            </span>
          </li>
        ))}
      </ul>
    </aside>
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
    <main className="login-rojo">
      {/* Fondo aurora animado (mismo componente, colores rojos) */}
      <AuroraBackground />

      {/* Figuras de cristal rojo que flotan detrás de la tarjeta */}
      <div className="lr-figuras" aria-hidden="true">
        <span className="lr-figura lr-figura--1" />
        <span className="lr-figura lr-figura--2" />
        <span className="lr-figura lr-figura--3" />
        <span className="lr-figura lr-figura--4" />
        <span className="lr-figura lr-figura--5" />
        <span className="lr-figura lr-figura--6" />
      </div>

      <div className="lr-contenedor">
        {/* ================= Formulario ================= */}
        <section className="lr-form">
          {/* Logo en celular (el panel derecho se oculta) */}
          <div className="lr-logo-movil">
            <img src={logo} alt="DIDEMO · Distribuidora de Motores S.A." />
          </div>

          <h1 className="lr-titulo">Bienvenido</h1>
          <p className="lr-subtitulo">Inicia sesión en el Sistema de Gestión Documental</p>

          <form onSubmit={enviar} className="lr-formulario">
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            {/* Correo (la etiqueta no se ve, pero el lector de pantalla la lee) */}
            <div className="lr-campo">
              <label htmlFor="correo" className="sr-only">Correo electrónico</label>
              <Mail className="lr-campo-icono" aria-hidden="true" />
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
            <div className="lr-campo">
              <label htmlFor="contrasena" className="sr-only">Contraseña</label>
              <LockKeyhole className="lr-campo-icono" aria-hidden="true" />
              <input
                id="contrasena"
                type={verContrasena ? 'text' : 'password'}
                autoComplete="current-password"
                required
                placeholder="Contraseña"
                value={contrasena}
                onChange={(e) => setContrasena(e.target.value)}
                disabled={enviando}
                className="lr-campo-con-boton"
              />
              <button
                type="button"
                className="lr-ver"
                onClick={() => setVerContrasena((v) => !v)}
                aria-label={verContrasena ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                aria-pressed={verContrasena}
              >
                {verContrasena ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
              </button>
            </div>

            <button type="submit" className="lr-boton" disabled={enviando}>
              {enviando ? (
                <>
                  <span className="lr-girando" aria-hidden="true" />
                  Iniciando sesión…
                </>
              ) : (
                <>
                  Iniciar sesión
                  <ArrowRight className="size-5" aria-hidden="true" />
                </>
              )}
            </button>
          </form>

          <div className="lr-pie">
            <span aria-hidden="true" />
            <p>
              <ShieldCheck className="size-5" aria-hidden="true" />
              Acceso seguro y controlado
            </p>
            <span aria-hidden="true" />
          </div>

          <p className="lr-ayuda">¿Olvidaste tu contraseña? Solicita ayuda al administrador.</p>
        </section>

        {/* ================= Panel derecho ================= */}
        <PanelInformativo />
      </div>
    </main>
  );
}