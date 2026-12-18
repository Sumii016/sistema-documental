import type { Accion, RegistroAuditoria } from '@/tipos';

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
    CARPETA_MOVIDA: 'Movió una carpeta',
    DOCUMENTO_APROBADO: 'Aprobó el documento',
    DOCUMENTO_RECHAZADO: 'Rechazó el documento',
    DOCUMENTO_REENVIADO: 'Reenvió el documento al jefe',
    EDICION_SOLICITADA: 'Pidió permiso para editar',
    EDICION_APROBADA: 'Aprobó el permiso de edición',
    EDICION_RECHAZADA: 'Rechazó el permiso de edición',
    AJUSTES_LECTURA_CAMBIADOS: 'Cambió la lectura de documentos',
    DOCUMENTO_CLASIFICADO: 'Clasificó un documento',
    ESCANER_CONFIGURADO: 'Configuró una impresora',
    SAP_CONFIGURADO: 'Configuró la conexión con SAP',
    MODULO_CREADO: 'Creó un módulo',
    MODULO_ACTUALIZADO: 'Cambió un módulo',
    SUBMODULO_CREADO: 'Creó un submódulo',
    SUBMODULO_ACTUALIZADO: 'Cambió un submódulo',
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
    DOCUMENTO_APROBADO: 'bg-emerald-100 text-emerald-800',
    DOCUMENTO_RECHAZADO: 'bg-red-100 text-red-800',
    DOCUMENTO_REENVIADO: 'bg-amber-100 text-amber-900',
    EDICION_SOLICITADA: 'bg-amber-100 text-amber-900',
    EDICION_APROBADA: 'bg-emerald-100 text-emerald-800',
    EDICION_RECHAZADA: 'bg-red-100 text-red-800',
    AJUSTES_LECTURA_CAMBIADOS: 'bg-slate-100 text-slate-800',
    DOCUMENTO_CLASIFICADO: 'bg-sky-100 text-sky-800',
    ESCANER_CONFIGURADO: 'bg-slate-100 text-slate-800',
    SAP_CONFIGURADO: 'bg-slate-100 text-slate-800',
};

/** Todas las acciones, en el orden de arriba (para el filtro de Actividad) */
export const ACCIONES = Object.keys(ETIQUETA_ACCION) as Accion[];

// ------------------------------------------------------------
// Detalle de un registro: a dónde lleva y qué se hizo
// ------------------------------------------------------------

/** Nombres de los campos que se cambian, como se ven en pantalla */
const CAMPOS: Record<string, string> = {
    tipo: 'tipo',
    numeroDocumento: 'número',
    rtn: 'RTN',
    nombre: 'cliente/proveedor',
    fechaDocumento: 'fecha',
    codigoCliente: 'código de cliente',
    vendedor: 'vendedor',
    tipoVenta: 'tipo de venta',
    ordenCompra: 'orden de compra',
    activo: 'activo/inactivo',
    orden: 'orden',
    moduloId: 'módulo',
    campos: 'campos propios',
    pistas: 'palabras clave',
};

const texto = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null);

/** A qué página lleva el registro al darle clic (null = no hay página) */
export function destinoDe(r: RegistroAuditoria): string | null {
    if (!r.entidadId) return null;
    // las acciones con la contraseña no tienen página que abrir
    if (r.accion === 'CONTRASENA_CAMBIADA' || r.accion === 'CONTRASENA_RESTABLECIDA') return null;
    switch (r.entidad) {
        case 'documento':
            return `/documentos/${r.entidadId}`;
        case 'departamento':
            return `/departamentos/${r.entidadId}`;
        case 'usuario':
            return '/usuarios';
        default:
            return null;
    }
}

/** Nombre corto de lo que se tocó: "factura 001.pdf", "Finanzas"… */
export function nombreDe(r: RegistroAuditoria): string | null {
    const d = r.detalle ?? {};
    return texto(d.nombre) ?? texto(d.numeroFactura) ?? texto(d.correo) ?? texto(d.departamento);
}

/**
 * Lo importante de lo que se hizo, en una o dos líneas:
 * la justificación de una edición, el motivo de un rechazo, qué campos cambiaron, de dónde a dónde se movió.
 */
export function detalleDe(r: RegistroAuditoria): string[] {
    const d = r.detalle ?? {};
    const lineas: string[] = [];
    const justificacion = texto(d.justificacion);
    const motivo = texto(d.motivo);
    if (justificacion) lineas.push(`Justificación: “${justificacion}”`);
    if (motivo) lineas.push(`Motivo: “${motivo}”`);
    if (d.cambios && typeof d.cambios === 'object') {
        const campos = Object.keys(d.cambios as Record<string, unknown>)
            .map((c) => (c === 'nombre' && r.entidad !== 'documento' ? 'nombre' : CAMPOS[c]))
            .filter(Boolean);
        if (campos.length > 0) lineas.push(`Cambió: ${campos.join(', ')}`);
    }
    if (texto(d.de) && texto(d.a)) lineas.push(`De ${d.de} a ${d.a}`);
    return lineas;
}