import type { Accion } from '@/tipos';

export const ACCIONES: Accion[] = [
    'LOGIN_OK',
    'LOGIN_FALLIDO',
    'LOGOUT',
    'FACTURA_SUBIDA',
    'DOCUMENTO_VISTO',
    'FACTURA_DESCARGADA',
    'USUARIO_CREADO',
    'USUARIO_ACTUALIZADO',
    'CONTRASENA_RESTABLECIDA',
];

export const ETIQUETA_ACCION: Record<Accion, string> = {
    LOGIN_OK: 'Inició sesión',
    LOGIN_FALLIDO: 'Intento fallido',
    LOGOUT: 'Cerró sesión',
    FACTURA_SUBIDA: 'Subió factura',
    DOCUMENTO_VISTO: 'Vio documento',
    FACTURA_DESCARGADA: 'Descargó factura',
    USUARIO_CREADO: 'Creó usuario',
    USUARIO_ACTUALIZADO: 'Actualizó usuario',
    CONTRASENA_RESTABLECIDA: 'Restableció contraseña',
    DEPARTAMENTO_CREADO: 'Creó un departamento',
    DEPARTAMENTO_ACTUALIZADO: 'Cambió un departamento',
    MIEMBRO_AGREGADO: 'Agregó a una persona',
    MIEMBRO_ACTUALIZADO: 'Cambió permisos',
    MIEMBRO_QUITADO: 'Quitó a una persona',
    CARPETA_CREADA: 'Creó una carpeta',
    CARPETA_RENOMBRADA: 'Renombró una carpeta',
    CARPETA_ELIMINADA: 'Mandó una carpeta a la papelera',
    CARPETA_RESTAURADA: 'Restauró una carpeta',
    DOCUMENTO_SUBIDO: 'Subió el documento',
    DOCUMENTO_DESCARGADO: 'Descargó el documento',
    DOCUMENTO_ACTUALIZADO: 'Editó los datos',
    DOCUMENTO_ELIMINADO: 'Mandó el documento a la papelera',
    DOCUMENTO_RESTAURADO: 'Restauró el documento',
    CONTRASENA_CAMBIADA: 'Cambió su contraseña',
    DOCUMENTO_MOVIDO: 'Movió un documento',
};

// fondos claros con texto oscuro: se leen bien y se distinguen tambien por el texto
export const COLOR_ACCION: Partial<Record<Accion, string>> = {
    LOGIN_OK: 'bg-slate-100 text-slate-700',
    LOGIN_FALLIDO: 'bg-red-100 text-red-800',
    LOGOUT: 'bg-slate-100 text-slate-700',
    FACTURA_SUBIDA: 'bg-green-100 text-green-800',
    DOCUMENTO_VISTO: 'bg-sky-100 text-sky-800',
    FACTURA_DESCARGADA: 'bg-blue-100 text-blue-800',
    USUARIO_CREADO: 'bg-violet-100 text-violet-800',
    USUARIO_ACTUALIZADO: 'bg-violet-100 text-violet-800',
    CONTRASENA_RESTABLECIDA: 'bg-amber-100 text-amber-900',
};