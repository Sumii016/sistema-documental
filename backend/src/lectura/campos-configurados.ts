// Lectura según lo que el ADMIN configuró en cada submódulo:
//  - sugerirPorPistas: ¿qué tipo de documento parece? (contrato, expediente…)
//  - extraerCampos: busca cada campo por cómo aparece escrito en el papel
// funciones puras: reciben texto, devuelven datos, no guardan ni registran nada (el texto es de clientes)

import { type CampoDefinido, type DatosExtra, normalizarValor } from '../tipos-documento/campos';
import type { Sugerencia } from './clasificador';
import { valoresTrasEtiquetas } from './etiquetas';

/** sin tildes, minúsculas y espacios simples: "CLÁUSULA  Primera" -> "clausula primera" */
export function simplificar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export interface TipoConPistas {
  codigo: string;
  nombre: string;
  pistas: string[];
}

/**
 * Cuenta cuántas pistas de cada submódulo trae el texto y sugiere el que más tiene.
 * Para sugerir: al menos 2 pistas (o la única que tenga) y al menos la mitad de las suyas.
 * Empate: no se sugiere nada (mejor no adivinar).
 */
export function sugerirPorPistas(texto: string, tipos: TipoConPistas[]): Sugerencia | undefined {
  const t = simplificar(texto);
  const puntajes = tipos
    .filter((x) => x.pistas.length > 0)
    .map((x) => {
      const encontradas = x.pistas.filter((p) => p.trim() && t.includes(simplificar(p.trim())));
      return { tipo: x, encontradas, proporcion: encontradas.length / x.pistas.length };
    })
    .filter((p) => p.encontradas.length >= Math.min(2, p.tipo.pistas.length) && p.proporcion >= 0.5)
    .sort((a, b) => b.encontradas.length - a.encontradas.length || b.proporcion - a.proporcion);

  const [mejor, segundo] = puntajes;
  if (!mejor) return undefined;
  if (segundo && segundo.encontradas.length === mejor.encontradas.length && segundo.proporcion === mejor.proporcion) {
    return undefined;
  }
  const ejemplos = mejor.encontradas.slice(0, 3).map((p) => `"${p}"`).join(', ');
  return {
    tipo: mejor.tipo.codigo,
    motivo: `trae ${mejor.encontradas.length} de ${mejor.tipo.pistas.length} palabras clave de ${mejor.tipo.nombre} (${ejemplos})`,
  };
}

/**
 * Busca cada campo por cómo aparece en el papel:
 *  1. la línea que contiene la etiqueta (sin importar tildes ni mayúsculas)
 *  2. el valor es lo que sigue en la MISMA línea; si no hay nada, la línea siguiente
 *  3. se convierte al formato del campo (fecha, número, RTN); si no encaja, se deja vacío
 */
export function extraerCampos(texto: string, campos: CampoDefinido[]): DatosExtra {
  const datos: DatosExtra = {};
  for (const campo of campos) {
    for (const { valor } of valoresTrasEtiquetas(texto, campo.comoAparece)) {
      const normal = extraerSegunTipo(campo, valor);
      if (normal) {
        datos[campo.clave] = normal;
        break; // encontrado: no se prueban las demás etiquetas
      }
    }
  }
  return datos;
}

/** Dentro del valor encontrado, toma solo lo que corresponde al tipo de campo */
function extraerSegunTipo(campo: CampoDefinido, valor: string): string | undefined {
  switch (campo.tipo) {
    case 'fecha': {
      const f = /(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4})/.exec(valor)?.[1];
      return f ? normalizarValor('fecha', f) : undefined;
    }
    case 'rtn': {
      const r = /(\d{4}[-\s]?\d{4}[-\s]?\d{6})/.exec(valor)?.[1];
      return r ? normalizarValor('rtn', r) : undefined;
    }
    case 'numero': {
      const n = /-?[\d,]+(?:\.\d+)?/.exec(valor)?.[0];
      return n ? normalizarValor('numero', n) : undefined;
    }
    case 'texto':
      return normalizarValor('texto', valor.slice(0, 120));
  }
}
