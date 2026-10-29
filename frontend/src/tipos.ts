export type Rol = 'ADMIN' | 'CARGADOR' | 'CONSULTA';

// lo mismo que devuelve el backend en /auth/login y auth/yo
export interface Usuario {
    id: string;
    correo: string;
    nombre: string;
    rol: Rol;
}

export const NOMBRE_ROL: Record<Rol, string> = {
    ADMIN: 'Administrador',
    CARGADOR: 'Cargador',
    CONSULTA: 'Consulta',
}