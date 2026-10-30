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