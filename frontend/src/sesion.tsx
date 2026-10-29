import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';
import type { Usuario } from './tipos';

interface ValorSesion {
  usuario: Usuario | null;
  cargando: boolean;
  iniciar: (correo: string, contrasena: string) => Promise<void>;
  cerrar: () => Promise<void>;
}

const ContextoSesion = createContext<ValorSesion | null>(null);

export function SesionProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [cargando, setCargando] = useState(true);

  // al abrir la app ya hay sesión? (la cookie la manda el navegador solo)
  useEffect(() => {
    api<Usuario>('/auth/yo')
      .then(setUsuario)
      .catch(() => setUsuario(null))
      .finally(() => setCargando(false));
  }, []);

  const iniciar = useCallback(async (correo: string, contrasena: string) => {
    const u = await api<Usuario>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ correo, contrasena }),
    });
    setUsuario(u);
  }, []);

  const cerrar = useCallback(async () => {
    try {
      await api<void>('/auth/logout', { method: 'POST' });
    } finally {
      setUsuario(null);
    }
  }, []);

  return (
    <ContextoSesion.Provider value={{ usuario, cargando, iniciar, cerrar }}>
      {children}
    </ContextoSesion.Provider>
  );
}

export function useSesion() {
  const valor = useContext(ContextoSesion);
  if (!valor) throw new Error('useSesion debe usarse dentro de <SesionProvider>');
  return valor;
}