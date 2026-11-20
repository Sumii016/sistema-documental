import {
  CreditCard, FileSignature, FileText, Files, Package, Receipt, ShoppingCart, type LucideIcon,
} from 'lucide-react';
import { api } from '@/api';
import type { TipoDocumento } from '@/tipos';

// MÓDULO    = un grupo (Facturas, Pagos, Inventario…)       -> tabla "modulos"
// SUBMÓDULO = un tipo de documento (Facturas Proveedores…)   -> tabla "tipos_documento"
// Los tipos sin módulo (Contrato, Otro) van "sueltos" en el menú.

export interface Submodulo extends TipoDocumento {
  moduloId: number | null;
}

export interface ModuloArbol {
  id: number;
  nombre: string;
  orden: number;
  activo: boolean;
  tipos: Submodulo[];
}

export interface Arbol {
  modulos: ModuloArbol[];
  sueltos: Submodulo[];
}

/** GET /tipos-documento/modulos: módulos con sus submódulos */
export const pedirArbol = () => api<Arbol>('/tipos-documento/modulos');

/** Solo lo activo: módulos activos con al menos un submódulo activo, y sueltos activos */
export function arbolActivo(a: Arbol): Arbol {
  return {
    modulos: a.modulos
      .filter((m) => m.activo)
      .map((m) => ({ ...m, tipos: m.tipos.filter((t) => t.activo) }))
      .filter((m) => m.tipos.length > 0),
    sueltos: a.sueltos.filter((t) => t.activo),
  };
}

/** "Otro": lo ven todos, no hace falta asignarlo */
export const TIPO_PARA_TODOS = 'OTR';

/**
 * Solo los submódulos permitidos en un departamento (tipoIds de /departamentos/mios).
 * null o undefined = sin filtrar (ADMIN). "Otro" queda siempre.
 */
export function arbolPermitido(a: Arbol, tipoIds: number[] | null | undefined): Arbol {
  if (!tipoIds) return a;
  const permitido = (t: Submodulo) => t.codigo === TIPO_PARA_TODOS || tipoIds.includes(t.id);
  return {
    modulos: a.modulos
      .map((m) => ({ ...m, tipos: m.tipos.filter(permitido) }))
      .filter((m) => m.tipos.length > 0),
    sueltos: a.sueltos.filter(permitido),
  };
}

/** Todos los submódulos del árbol, en una lista */
export const todosLosTipos = (a: Arbol): Submodulo[] => [...a.modulos.flatMap((m) => m.tipos), ...a.sueltos];

/** Página de un módulo; con `sub`, abierta en ese submódulo */
export function rutaModulo(id: number, sub?: string): string {
  return `/modulo/${id}${sub ? `?sub=${encodeURIComponent(sub)}` : ''}`;
}

/** Página de un tipo suelto (sin módulo) */
export function rutaSuelto(codigo: string): string {
  return `/modulos/${encodeURIComponent(codigo)}`;
}

/** Dónde se ve un tipo, esté o no dentro de un módulo */
export function rutaDeTipo(codigo: string, arbol: Arbol | null): string {
  const modulo = arbol?.modulos.find((m) => m.tipos.some((t) => t.codigo === codigo));
  return modulo ? rutaModulo(modulo.id, codigo) : rutaSuelto(codigo);
}

/** Ícono según el nombre (si no reconoce el nombre: una hoja). */
export function iconoDeModulo(nombre: string): LucideIcon {
  const n = nombre.toLowerCase();
  if (n.includes('factura')) return Receipt;
  if (n.includes('pago')) return CreditCard;
  if (n.includes('inventario')) return Package;
  if (n.includes('orden')) return ShoppingCart;
  if (n.includes('contrat')) return FileSignature;
  if (n.includes('otro')) return Files;
  return FileText;
}

// Cuando el ADMIN cambia módulos o submódulos, el menú se vuelve a cargar con este aviso
const EVENTO = 'sgd:modulos-cambiados';
export const avisarCambioModulos = () => window.dispatchEvent(new Event(EVENTO));
export function alCambiarModulos(fn: () => void): () => void {
  window.addEventListener(EVENTO, fn);
  return () => window.removeEventListener(EVENTO, fn);
}