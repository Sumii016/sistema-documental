// lee el texto de CUALQUIER documento (factura, orden de compra, recibo, contrato...)
// y SUGIERE los datos esenciales para encontrarlo despues
// funciones puras: reciben texto, devuelven datos, no guardan ni registran nada

export interface DatosLeidos {
  numeroDocumento?: string;
  rtn?: string; // 14 digitos
  nombre?: string; // cliente, proveedor o beneficiario
  fechaDocumento?: string; // aaaa-mm-dd
}

export interface ResultadoLectura {
  campos: DatosLeidos;
  advertencias: string[];
}

export interface OpcionesLectura {
  /**
   * rTN de nuestra propia empresa En una factura de proveedor, el "cliente" somos nosotros:
   * ese RTN y ese nombre no sirven para buscar, asi que se saltan
   */
  rtnPropio?: string;
}

// un valor termina donde empiezan 2+ espacios, otra etiqueta ("Vendedor:", "RTN:") o el fin de linea
// (el OCR a veces agrega un simbolo suelto antes de la etiqueta: "+RTN:")
const FIN = String.raw`(?=\s{2,}|\s+[^\sA-Za-z0-9]?[A-ZÁÉÍÓÚÑ][A-Za-záéíóúñÑ.]*\s*:|$)`;
const FECHA = String.raw`(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4})`;

function buscar(texto: string, patron: RegExp): string | undefined {
  return patron.exec(texto)?.[1]?.trim() || undefined;
}

/** "02/11/2026" o "2026-11-02" -> "2026-11-02" (undefined si la fecha no existe) */
export function normalizarFecha(valor?: string): string | undefined {
  if (!valor) return undefined;
  let a: number, m: number, d: number;
  let r = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(valor);
  if (r) [a, m, d] = [+r[1], +r[2], +r[3]];
  else {
    r = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(valor);
    if (!r) return undefined;
    [d, m, a] = [+r[1], +r[2], +r[3]];
  }
  const f = new Date(Date.UTC(a, m - 1, d));
  if (f.getUTCFullYear() !== a || f.getUTCMonth() !== m - 1 || f.getUTCDate() !== d) return undefined;
  return `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function numero(t: string): string | undefined {
  // 1. formato de factura del SAR: 000-001-01-00012345
  const sar = buscar(t, /\b(\d{3}-\d{3}-\d{2}-\d{8})\b/);
  if (sar) return sar;
  // 2. despues de una etiqueta: "Orden de compra No. OC-2026-15", "Recibo de pago #4521", "Cheque N° 001234".
  //    Se revisan TODAS las coincidencias: la primera puede ser una palabra ("DOCUMENTO FICTICIO").
  const etiqueta = String.raw`(?:factura|cotizaci[oó]n|proforma|pedido|nota\s+de\s+(?:cr[eé]dito|d[eé]bito)|orden(?:\s+de\s+compra)?|recibo(?:\s+de\s+pago)?|cheque|transferencia|contrato|acta|documento|referencia|n[úu]mero|no\.|n[°º])`;
  // entre la etiqueta y el numero puede haber un simbolo que el OCR leyo mal ("N°" -> "9")
  const patron = new RegExp(
    String.raw`${etiqueta}\s*(?:no\.?|n[°º]|n[úu]mero|#)?\s*[:.#]?\s*(?:\S{1,2}\s+)?([A-Z0-9][A-Z0-9/-]{2,29})\b`,
    'gi',
  );
  for (const m of t.matchAll(patron)) {
    // Debe tener al menos un dígito (si no, es una palabra: "Factura Comercial")
    if (/\d/.test(m[1])) return m[1].toUpperCase();
  }
  return undefined;
}

const soloDigitos = (v: string) => v.replace(/\D/g, '');

/** Todos los RTN del texto, en orden. Se toma el primero que NO sea el nuestro. */
function rtn(t: string, propio?: string): string | undefined {
  for (const m of t.matchAll(/R\.?\s?T\.?\s?N\.?\s*:?\s*(\d{4}[-\s]?\d{4}[-\s]?\d{6})\b/gi)) {
    const valor = soloDigitos(m[1]);
    if (valor !== propio) return valor;
  }
  return undefined;
}

/** Quita lo que suele venir pegado al nombre: la dirección, el teléfono... */
function limpiarNombre(valor: string): string {
  return valor
    .split(/\s+[-–—]\s+/)[0] // "Empresa X - Tegucigalpa"
    .split(/,\s+(?!S\.?\s?A\b|S\.?\s?de\s+R)/i)[0] // "Empresa X, Blvd. ..." (pero no "Empresa, S.A.")
    .trim()
    .slice(0, 150);
}

/** El primer "Cliente:", "Proveedor:"... cuyo renglón no tenga NUESTRO RTN */
function nombre(t: string, propio?: string): string | undefined {
  const patron = new RegExp(
    String.raw`(?:cliente|proveedor|raz[oó]n\s+social|beneficiario|p[áa]guese\s+a(?:\s+la\s+orden\s+de)?|recib(?:imos|ido)\s+de|señor(?:es)?|nombre)\s*:\s*(.+?)${FIN}`,
    'gim',
  );
  for (const m of t.matchAll(patron)) {
    const inicio = t.lastIndexOf('\n', m.index) + 1;
    const finLinea = t.indexOf('\n', m.index);
    const renglon = t.slice(inicio, finLinea === -1 ? undefined : finLinea);
    if (propio && soloDigitos(renglon).includes(propio)) continue; // somos nosotros
    const limpio = limpiarNombre(m[1]);
    if (limpio.length >= 2) return limpio;
  }
  return undefined;
}

// Termina como razón social: "S.A.", "S. de R.L.", "S.A. de C.V.", "Ltda.", "Cía."
const RAZON_SOCIAL = /\b(?:S\.?\s?A\.?(?:\s+de\s+C\.?\s?V\.?)?|S\.?\s+de\s+R\.?\s?L\.?|Ltda\.?|C[ií]a\.?)\s*$/i;

/**
 * Quien EMITE el documento: suele ser el primer renglón de arriba con razón social
 * ("Repuestos Ficticios, S. de R.L."). Se salta si justo debajo está NUESTRO RTN
 * (entonces el emisor somos nosotros, por ejemplo en una factura a un cliente).
 */
function emisor(t: string, propio?: string): string | undefined {
  const renglones = t.split('\n').map((r) => r.trim());
  for (let i = 0; i < Math.min(renglones.length, 8); i++) {
    const r = renglones[i];
    if (!RAZON_SOCIAL.test(r) || /\d{3}/.test(r) || /:/.test(r)) continue;
    const debajo = soloDigitos(renglones.slice(i + 1, i + 3).join(' '));
    if (propio && debajo.includes(propio)) continue;
    return r.slice(0, 150);
  }
  return undefined;
}

export function interpretarDocumento(texto: string, opciones: OpcionesLectura = {}): ResultadoLectura {
  const t = texto.replace(/\r/g, '');
  const propio = opciones.rtnPropio ? soloDigitos(opciones.rtnPropio) : undefined;
  const advertencias: string[] = [];

  const campos: DatosLeidos = {
    numeroDocumento: numero(t),
    rtn: rtn(t, propio),
    // 1º "Cliente:"/"Proveedor:"... que no seamos nosotros; 2º quien emite el documento
    nombre: nombre(t, propio) ?? emisor(t, propio),
    fechaDocumento: normalizarFecha(
      // Primero la fecha con etiqueta; si no hay, la primera fecha del documento
      buscar(t, new RegExp(String.raw`(?:fecha(?:\s+de\s+emisi[oó]n)?|emisi[oó]n)\s*:?\s*${FECHA}`, 'i')) ??
        buscar(t, new RegExp(FECHA)),
    ),
  };

  for (const k of Object.keys(campos) as (keyof DatosLeidos)[]) {
    if (campos[k] === undefined) delete campos[k];
  }
  if (Object.keys(campos).length === 0) {
    advertencias.push('No se reconoció ningún dato. Llénelos a mano.');
  }
  return { campos, advertencias };
}