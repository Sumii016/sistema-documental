export type Rol = 'ADMIN' | 'USUARIO';

// lo mismo que devuelve el backend en /auth/login y auth/yo
export interface Usuario {
    id: string;
    correo: string;
    nombre: string;
    rol: Rol;
}

export const NOMBRE_ROL: Record<Rol, string> = {
    ADMIN: 'Administrador',
    USUARIO: 'Usuario',
};

// GET /departamentos/mios: mis departamentos y lo que puedo hacer en cada uno
export interface MiDepartamento {
  id: string;
  nombre: string;
  esJefe: boolean;
  puedeSubir: boolean;
  puedeDescargar: boolean;
  puedeCrearCarpetas: boolean;
  /** submódulos que veo en este departamento (sin contar "Otro"). null = todos (ADMIN) */
  tipoIds: number[] | null;
}

export type EstadoLectura = 'PENDIENTE' | 'PROCESANDO' | 'LEIDO' | 'ERROR' | 'NO_APLICA';

// un documento como lo devuelve el backend (las facturas son documentos de tipo FAC)

export interface Documento {
  id: string;
  nombreOriginal: string;
  mimeType: string;
  tamanoBytes: number;
  tipo: string; // "factura", "Otro" ...
  tipoCodigo: string; // "FAC", "OTR" ...
  numeroDocumento: string  | null;
  rtn: string | null;
  nombre: string | null; //cliente, proveedor o beneficiario
  fechaDocumento: string | null; // "AAAA-MM-DD"
  estadoLectura: EstadoLectura;
  departamentoId: string;
  departamento: string;
  carpetaId: string | null;
  carpeta: string | null;
  subidoPor: string;
  subidoEn: string;
  codigoCliente: string | null;
  vendedor: string | null;
  tipoVenta: string | null;
  ordenCompra: string | null;
}

// lo que sugiere POST /documentos/leer
export interface DatosLeidos {
  numeroDocumento?: string;
  rtn?: string;
  nombre?: string;
  fechaDocumento?: string;
}

export interface TipoDocumento {
  id: number;
  codigo: string;
  nombre: string;
  activo: boolean;
}

//respuesta paginada del backend (sirve para cualquier modulo)
export interface Pagina<T> {
  datos: T[];
  total: number;
  pagina: number;
  porPagina: number;
  totalPaginas: number;
}

// las acciones que registra la auditoria (ihual que ACCIONES en el backend )

export type Accion =
  | 'LOGIN_OK'
  | 'LOGIN_FALLIDO'
  | 'LOGOUT'
  | 'FACTURA_SUBIDA'
  | 'FACTURA_DESCARGADA'
  | 'DOCUMENTO_VISTO'
  | 'USUARIO_CREADO'
  | 'USUARIO_ACTUALIZADO'
  | 'CONTRASENA_RESTABLECIDA'
  | 'DEPARTAMENTO_CREADO'
  | 'DEPARTAMENTO_ACTUALIZADO'
  | 'MIEMBRO_AGREGADO'
  | 'MIEMBRO_ACTUALIZADO'
  | 'MIEMBRO_QUITADO'
  | 'CARPETA_CREADA'
  | 'CARPETA_RENOMBRADA'
  | 'CARPETA_ELIMINADA'
  | 'CARPETA_RESTAURADA'
  | 'DOCUMENTO_SUBIDO'
  | 'DOCUMENTO_DESCARGADO'
  | 'DOCUMENTO_ACTUALIZADO'
  | 'DOCUMENTO_ELIMINADO'
  | 'DOCUMENTO_RESTAURADO'
  | 'CONTRASENA_CAMBIADA'
  | 'DOCUMENTO_MOVIDO';

// un registro de GET /auditoria
export interface RegistroAuditoria {
  id: string;
  ocurridoEn: string;
  usuario: string | null;
  accion: Accion;
  entidad: string | null;
  entidadId: string | null;
  detalle: Record<string, unknown> | null;
  ip: string | null;
  idPeticion: string | null;
}

// lo que devuelve GET /usuarios (nunca trae contraseñas ni hashes)
export interface UsuarioAdmin {
  id: string;
  correo: string;
  nombre: string;
  rol: Rol;
  activo: boolean;
  creadoEn: string;
  ultimoAcceso: string | null;
}