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

// lo que devuelve GET /facturas-por-cobrar en cada fila
export interface FacturaPorCobrar {
  id: string;
  numeroFactura: string;
  cai: string;
  fechaEmision: string;      // 'AAAA-MM-DD'
  fechaVencimiento: string;
  clienteNombre: string;
  clienteRtn: string | null;
  vendedor: string;
  sucursal: string;
  condicionPago: string;
  moneda: string;            // 'HNL' o 'USD'
  subtotal: string;          // los montos llegan como texto para no perder centavos
  isv15: string;
  isv18: string;
  total: string;
  referenciaOdoo: string | null;
  creadoPor: string;
  creadoEn: string;
}

// respuesta paginada del backend (sirve para cualquier modulo)
export interface Pagina<T> {
  datos: T[];
  total: number;
  pagina: number;
  porPagina: number;
  totalPaginas: number;
}

// las acciones que registra la auditoria (igual que ACCIONES en el backend)
export type Accion =
  | 'LOGIN_OK'
  | 'LOGIN_FALLIDO'
  | 'LOGOUT'
  | 'FACTURA_SUBIDA'
  | 'FACTURA_DESCARGADA'
  | 'DOCUMENTO_VISTO'
  | 'USUARIO_CREADO'
  | 'USUARIO_ACTUALIZADO'
  | 'CONTRASENA_RESTABLECIDA';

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