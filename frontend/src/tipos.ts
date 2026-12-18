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
  puedeAprobar: boolean; // jefe o con el permiso "Aprobar": revisa documentos y permisos de edición
  /** submódulos que veo en este departamento (sin contar "Otro"). null = todos (ADMIN) */
  esHistorico: boolean; // datos historicos, solo admin
  tipoIds: number[] | null;
}

export type EstadoLectura = 'PENDIENTE' | 'PROCESANDO' | 'LEIDO' | 'ERROR' | 'NO_APLICA';

// aprobación del jefe del departamento (los documentos viejos quedaron APROBADO)
export type EstadoAprobacion = 'PENDIENTE' | 'APROBADO' | 'RECHAZADO';
export type EstadoSolicitud = 'PENDIENTE' | 'APROBADA' | 'RECHAZADA' | 'USADA';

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
  datos: Record<string, string>; // campos propios del submódulo: { numero_contrato: "C-045" }
  // de dónde vino si no lo subió una persona: { fuente: 'SAP', docNum, respuesta: <lo que respondió SAP> }
  origen?: Record<string, unknown> | null;
  estadoAprobacion: EstadoAprobacion;
  motivoRechazo: string | null; // solo si el jefe lo rechazó
  revisadoEn: string | null;
}

// GET /aprobaciones/documentos/:id/edicion: ¿puedo editar este documento?
export interface EstadoEdicion {
  edicionDirecta: boolean; // jefe/ADMIN, o quien lo subió mientras no está aprobado
  justificacionObligatoria: boolean; // jefe/ADMIN editando algo ya aprobado
  solicitud: {
    id: string;
    estado: EstadoSolicitud;
    justificacion: string;
    motivoRechazo: string | null;
    creadoEn: string;
    revisadoEn: string | null;
  } | null;
}

// GET /aprobaciones/pendientes (bandeja del jefe)
export interface DocumentoPorAprobar {
  id: string;
  nombreOriginal: string;
  mimeType: string;
  tipo: string;
  tipoCodigo: string;
  numeroDocumento: string | null;
  departamentoId: string;
  departamento: string;
  carpeta: string | null;
  subidoPor: string;
  subidoPorNombre: string | null;
  subidoEn: string;
}

export interface SolicitudPorAprobar {
  id: string;
  documentoId: string;
  nombreOriginal: string;
  tipo: string;
  departamentoId: string;
  departamento: string;
  solicitadoPor: string;
  solicitadoPorNombre: string;
  justificacion: string;
  creadoEn: string;
}

// GET /aprobaciones/mias (lo que yo envié)
export interface MiDocumentoEnviado {
  id: string;
  nombreOriginal: string;
  departamento: string;
  departamentoId: string;
  estadoAprobacion: EstadoAprobacion;
  motivoRechazo: string | null;
  subidoEn: string;
  revisadoEn: string | null;
}

export interface MiSolicitud {
  id: string;
  documentoId: string;
  nombreOriginal: string;
  departamento: string;
  justificacion: string;
  estado: EstadoSolicitud;
  motivoRechazo: string | null;
  creadoEn: string;
  revisadoEn: string | null;
}

// lo que sugiere POST /documentos/leer
export interface DatosLeidos {
  numeroDocumento?: string;
  rtn?: string;
  nombre?: string;
  fechaDocumento?: string;
}

// Campos propios de un submódulo (los define el ADMIN en Admin -> Módulos)
export type TipoCampo = 'texto' | 'numero' | 'fecha' | 'rtn';
export interface CampoDefinido {
  clave: string; // interna: "numero_contrato" (no cambia)
  etiqueta: string; // la que se ve: "No. de contrato"
  tipo: TipoCampo;
  obligatorio: boolean;
  comoAparece: string[]; // cómo viene escrito en el papel
}

export interface TipoDocumento {
  id: number;
  codigo: string;
  nombre: string;
  activo: boolean;
  campos?: CampoDefinido[]; // siempre llega del backend; opcional para objetos armados a mano
  pistas?: string[]; // palabras clave para reconocerlo al leerlo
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
  | 'DOCUMENTO_MOVIDO'
  | 'CARPETA_MOVIDA'
  | 'DOCUMENTO_APROBADO'
  | 'DOCUMENTO_RECHAZADO'
  | 'DOCUMENTO_REENVIADO'
  | 'EDICION_SOLICITADA'
  | 'EDICION_APROBADA'
  | 'EDICION_RECHAZADA'
  | 'AJUSTES_LECTURA_CAMBIADOS'
  | 'DOCUMENTO_CLASIFICADO'
  | 'ESCANER_CONFIGURADO'
  | 'SAP_CONFIGURADO'
  | 'MODULO_CREADO'
  | 'MODULO_ACTUALIZADO'
  | 'SUBMODULO_CREADO'
  | 'SUBMODULO_ACTUALIZADO';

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