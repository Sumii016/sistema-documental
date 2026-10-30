import { Navigate, Outlet } from 'react-router';
import { useSesion } from '@/sesion';
import type { Rol } from '@/tipos';

// si el rol no esta en la lista, regresa al inicio
// es comodidad: el backend igual responde 403 si alguien se lo salta
export default function RutaConRol({ roles }: { roles: Rol[] }) {
    const { usuario } = useSesion();
    return usuario && roles.includes(usuario.rol) ? <Outlet /> : <Navigate to="/" replace />;
}