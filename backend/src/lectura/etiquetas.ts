// Busca valores DESPUÉS de una etiqueta ("Arrendador:", "Expediente No.") en el texto de un documento.
// Sin tildes, sin mayúsculas y con cualquier cantidad de espacios.
// funciones puras: no guardan ni registran nada (el texto es de clientes)

/** Las etiquetas que el ADMIN agrega en Admin -> Lectura (valen para TODOS los documentos) */
export interface EtiquetasLectura {
  nombre: string[];
  numero: string[];
  fecha: string[];
}

export const SIN_ETIQUETAS: EtiquetasLectura = { nombre: [], numero: [], fecha: [] };

/** misma longitud que el original: sin tildes y en minúsculas (así las posiciones coinciden) */
function comparable(linea: string): string {
  return linea.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

const escapar = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Por cada etiqueta (en orden) y cada renglón donde aparezca: lo que sigue en el MISMO renglón
 * hasta 2+ espacios; si no hay nada, el siguiente renglón con texto.
 * Devuelve también el renglón completo (para descartar los que son de nuestra empresa).
 */
export function valoresTrasEtiquetas(texto: string, etiquetas: string[]): { valor: string; renglon: string }[] {
  const lineas = texto
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.normalize('NFC'));
  const comparables = lineas.map(comparable);
  const encontrados: { valor: string; renglon: string }[] = [];

  for (const etiqueta of etiquetas) {
    const palabras = comparable(etiqueta.normalize('NFC')).trim().split(/\s+/).filter(Boolean);
    if (palabras.length === 0) continue;
    // la etiqueta debe empezar en un borde de palabra ("folio" no encuentra "portafolio")
    const patron = new RegExp(`(?:^|[^a-z0-9])(${palabras.map(escapar).join('\\s+')})`);
    for (let i = 0; i < lineas.length; i++) {
      const m = patron.exec(comparables[i]!);
      if (!m) continue;
      const fin = m.index + m[0].length;
      let valor = lineas[i]!
        .slice(fin)
        .replace(/^[\s:#.\-–=]+/, '')
        .split(/\s{2,}|\t/)[0]!
        .trim();
      let renglon = lineas[i]!;
      if (!valor) {
        const j = lineas.findIndex((l, k) => k > i && l.trim());
        if (j !== -1) {
          valor = lineas[j]!.trim().split(/\s{2,}|\t/)[0]!;
          renglon = lineas[j]!;
        }
      }
      if (valor) encontrados.push({ valor, renglon });
    }
  }
  return encontrados;
}
