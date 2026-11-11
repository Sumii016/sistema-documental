import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';
import type { MiDepartamento, Usuario } from './tipos';

interface ValorSesion {
  usuario: Usuario | null;
  departamentos: MiDepartamento[]; // mis departamentos y mis permisos en cada uno
  cargando: boolean;
  iniciar: (correo: string, contrasena: string) => Promise<void>;
  cerrar: () => Promise<void>;
  recargarDepartamentos: () => Promise<void>;
  permisosEn: (departamentoId: string) => MiDepartamento | undefined;
}

const ContextoSesion = createContext<ValorSesion | null>(null);

export function SesionProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [departamentos, setDepartamentos] = useState<MiDepartamento[]>([]);
  const [cargando, setCargando] = useState(true);

  // los permisos se piden al backend, no se guardan en el navegador
  // (si el jefe los cambia, se ven al recargar la pagina)
  const recargarDepartamentos = useCallback(async () => {
    try {
      setDepartamentos(await api<MiDepartamento[]>('/departamentos/mios'));
    } catch {
      setDepartamentos([]);
    }
  }, []);

  // al abrir la app: ya hay sesion? (la cookie la manda el navegador solo)
  useEffect(() => {
    api<Usuario>('/auth/yo')
    .then(async (u) => {
      setUsuario(u);
      await recargarDepartamentos();
    })
    .catch(() => setUsuario(null))
    .finally(() => setCargando(false));
  }, [recargarDepartamentos]);

  const iniciar = useCallback(async (correo: string, contrasena: string) => {
    const u = await api<Usuario>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ correo, contrasena }),
    });
    setUsuario(u);
    await recargarDepartamentos();
  }, 
  [recargarDepartamentos],
);

  const cerrar = useCallback(async () => {
    try {
      await api<void>('/auth/logout', { method: 'POST' });
    } finally {
      setUsuario(null);
      setDepartamentos([]);
    }
  }, []);

  // solo sirve para mostrar u ocultar botones: el backend revisa el permiso de verdad
  const permisosEn = useCallback(
    (departamentoId: string) => departamentos.find((d) => d.id === departamentoId),
    [departamentos], 
  );

  return (
    <ContextoSesion.Provider value={{ usuario, departamentos, cargando, iniciar, cerrar, recargarDepartamentos, permisosEn }}>
      {children}
    </ContextoSesion.Provider>
  );
}

export function useSesion() {
  const valor = useContext(ContextoSesion);
  if (!valor) throw new Error('useSesion debe usarse dentro de <SesionProvider>');
  return valor;
}