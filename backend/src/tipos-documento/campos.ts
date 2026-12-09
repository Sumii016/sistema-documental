import { BadRequestException } from '@nestjs/common';
import { normalizarFecha } from '../lectura/lector-documentos';

/**
 * Campos propios de un submódulo, definidos por el ADMIN.
 * Los 4 campos comunes (número, RTN, nombre, fecha) siguen en sus columnas: estos son los EXTRA.
 */
export const TIPOS_CAMPO = ['texto', 'numero', 'fecha', 'rtn'] as const;
export type TipoCampo = (typeof TIPOS_CAMPO)[number];

export interface CampoDefinido {
  /** identificador interno: minúsculas y _ ("numero_contrato"). No se cambia: los documentos lo usan */
  clave: string;
  /** como se ve en pantalla ("No. de contrato") */
  etiqueta: string;
  tipo: TipoCampo;
  obligatorio: boolean;
  /** cómo viene escrito en el papel, para que la lectura lo encuentre ("Contrato No.", "No. de Contrato") */
  comoAparece: string[];
}

export const MAX_CAMPOS = 15;
export const MAX_PISTAS = 20;
const MAX_TEXTO = 200;

/** Datos de un documento: clave -> valor (siempre texto; fechas en AAAA-MM-DD) */
export type DatosExtra = Record<string, string>;

/** Convierte un valor al formato del campo. undefined = no es válido */
export function normalizarValor(tipo: TipoCampo, valor: string): string | undefined {
  const v = valor.trim();
  if (!v) return undefined;
  switch (tipo) {
    case 'texto':
      return v.slice(0, MAX_TEXTO);
    case 'fecha':
      return normalizarFecha(v);
    case 'rtn': {
      const d = v.replace(/[\s-]/g, '');
      return /^\d{14}$/.test(d) ? d : undefined;
    }
    case 'numero': {
      // "L 12,500.50" -> "12500.50"
      const n = v.replace(/[^\d.-]/g, '');
      return /^-?\d+(\.\d+)?$/.test(n) ? n : undefined;
    }
  }
}

/**
 * Revisa los datos que manda el navegador contra la definición del submódulo:
 *  - solo claves definidas (nada inventado), valores de texto
 *  - cada valor en su formato (fecha, número, RTN)
 *  - los obligatorios, si se pide
 * Devuelve los datos limpios (los vacíos no se guardan).
 */
export function validarDatos(
  definicion: CampoDefinido[],
  datos: Record<string, unknown>,
  opciones: { exigirObligatorios: boolean },
): DatosExtra {
  const porClave = new Map(definicion.map((c) => [c.clave, c]));
  const limpio: DatosExtra = {};
  for (const [clave, valor] of Object.entries(datos)) {
    const campo = porClave.get(clave);
    if (!campo) throw new BadRequestException(`El campo "${clave}" no existe en este submódulo`);
    if (valor === null || valor === undefined || valor === '') continue;
    if (typeof valor !== 'string') throw new BadRequestException(`"${campo.etiqueta}" debe ser texto`);
    if (!valor.trim()) continue;
    const normal = normalizarValor(campo.tipo, valor);
    if (normal === undefined) {
      const formato = { texto: 'texto', fecha: 'una fecha válida', rtn: 'un RTN de 14 dígitos', numero: 'un número' };
      throw new BadRequestException(`"${campo.etiqueta}" debe ser ${formato[campo.tipo]}`);
    }
    limpio[clave] = normal;
  }
  if (opciones.exigirObligatorios) {
    const faltan = definicion.filter((c) => c.obligatorio && !limpio[c.clave]).map((c) => c.etiqueta);
    if (faltan.length > 0) throw new BadRequestException(`Falta: ${faltan.join(', ')}`);
  }
  return limpio;
}
