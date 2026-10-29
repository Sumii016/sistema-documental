import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { Clock, LockKeyhole } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ErrorApi } from '@/api';
import { useSesion } from '@/sesion';
import logo from '@/assets/logo-didemo.png';
import carpetas from '@/assets/carpetas.jpg';

function mensajeDeError(e: unknown): string {
  if (e instanceof ErrorApi) {
    if (e.estado === 401) return 'Correo o contraseña incorrectos.';
    if (e.estado === 429) return 'Demasiados intentos. Espera un minuto e inténtalo de nuevo.';
    if (e.estado === 400) return 'Revisa que el correo esté bien escrito.';
  }
  return 'No se pudo conectar con el sistema. Inténtalo más tarde.';
}

export default function Login() {
  const { usuario, iniciar } = useSesion();
  const navegar = useNavigate();
  const [correo, setCorreo] = useState('');
  const [contrasena, setContrasena] = useState('');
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
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-wrap">
      {/* ---- Izquierda: texto e imagen ---- */}
      <section className="flex min-w-0 flex-[1_1_480px] flex-col justify-between gap-10 bg-[#f4f4f4] px-6 py-10 sm:p-16">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[2px] text-primary">Sistema Documental</p>
          <h1 className="mt-4 font-display text-4xl font-bold italic leading-[1.05] text-[#232323] lg:text-6xl">
            Tus documentos en un solo lugar
          </h1>
          <p className="mt-4 max-w-md text-xl leading-relaxed text-muted-foreground">
            Súbelos, búscalos en segundos y descárgalos de forma segura.
          </p>
        </div>

        <img
          src={carpetas}
          alt=""
          className="mx-auto w-60 animate-flotar motion-reduce:animate-none sm:w-[420px]"
        />

        <ul className="flex flex-col gap-3.5 text-[17px]">
          <li className="flex items-center gap-3">
            <LockKeyhole className="size-5 text-primary" aria-hidden="true" />
            Acceso solo con usuario autorizado
          </li>
          <li className="flex items-center gap-3">
            <Clock className="size-5 text-primary" aria-hidden="true" />
            Cada acción queda registrada
          </li>
        </ul>
      </section>

      {/* ---- Derecha: degradado y tarjeta ---- */}
      <section className="fondo-didemo flex min-w-0 flex-[1_1_480px] items-center justify-center px-6 py-16 animate-degradado motion-reduce:animate-none">
        <Card className="w-full max-w-[420px] py-10 shadow-2xl">
          <CardHeader className="gap-3 px-6 sm:px-10">
            <img
              src={logo}
              alt="DIDEMO · Distribuidora de Motores S.A. — Honda"
              className="mx-auto mb-4 h-[120px] w-full max-w-[340px] object-contain"
            />
            <CardTitle className="font-display text-3xl font-bold">Iniciar sesión</CardTitle>
            <CardDescription className="text-base">
              Ingresa con tu correo y la contraseña que te dio el administrador.
            </CardDescription>
          </CardHeader>

          <CardContent className="px-6 sm:px-10">
            <form onSubmit={enviar} className="flex flex-col gap-5">
              {error && (
                <Alert variant="destructive">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              <div className="grid gap-2">
                <Label htmlFor="correo">Correo</Label>
                <Input
                  id="correo"
                  type="email"
                  autoComplete="username"
                  required
                  placeholder="tucorreo@ejemplo.com"
                  className="h-12 text-base"
                  value={correo}
                  onChange={(e) => setCorreo(e.target.value)}
                />
              </div>

              <div className="grid gap-2">
                <Label htmlFor="contrasena">Contraseña</Label>
                <Input
                  id="contrasena"
                  type="password"
                  autoComplete="current-password"
                  required
                  className="h-12 text-base"
                  value={contrasena}
                  onChange={(e) => setContrasena(e.target.value)}
                />
              </div>

              <Button type="submit" className="h-12 text-base" disabled={enviando}>
                {enviando ? 'Entrando…' : 'Entrar'}
              </Button>

              <p className="text-center text-sm text-muted-foreground">
                ¿Olvidaste tu contraseña? Pide al administrador que la restablezca.
              </p>
            </form>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}