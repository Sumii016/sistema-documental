// lee el texto de CUALQUIER documento (factura, orden de compra, recibo, contrato...)
// y SUGIERE los datos esenciales para encontrarlo despues
// funciones puras: reciben texto, devuelven datos, no guardan ni registran nada

import { type EtiquetasLectura, SIN_ETIQUETAS, valoresTrasEtiquetas } from './etiquetas';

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
  /** nombre de nuestra empresa (EMPRESA_NOMBRE en .env): nunca se toma como cliente o proveedor */
  nombrePropio?: string;
  /** etiquetas que agregó el ADMIN (Admin -> Lectura): se buscan ANTES que las de siempre */
  etiquetas?: EtiquetasLectura;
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

function numero(t: string, etiquetas: string[] = []): string | undefined {
  // 1. formato de factura del SAR: 000-001-01-00012345
  //    (o con las 3 primeras partes juntas: 02800101-00000436). Primero el que va después de "Factura";
  //    si no, el primero que NO sea del "Rango autorizado: Desde ... Hasta ..." (que tiene el mismo formato)
  const SAR = String.raw`\d{3}-?\d{3}-?\d{2}-\d{8}`;
  const conEtiqueta = buscar(t, new RegExp(String.raw`factura\s*(?:n[oº°]\.?|#|n[úu]mero)?\s*:?\s*(${SAR})\b`, 'i'));
  if (conEtiqueta) return conEtiqueta;
  for (const m of t.matchAll(new RegExp(String.raw`\b(${SAR})\b`, 'g'))) {
    const antes = t.slice(Math.max(0, m.index - 15), m.index);
    if (!/desde|hasta/i.test(antes)) return m[1];
  }
  // 2. las etiquetas que agregó el ADMIN ("Expediente", "Folio"): el primer código con un dígito
  for (const { valor } of valoresTrasEtiquetas(t, etiquetas)) {
    const codigo = /\b([A-Z0-9][A-Z0-9/-]{1,29})\b/i.exec(valor.replace(/^(?:no\.?|n[°º]|#)\s*/i, ''))?.[1];
    if (codigo && /\d/.test(codigo)) return codigo.toUpperCase();
  }
  // 3. despues de una etiqueta: "Orden de compra No. OC-2026-15", "Recibo de pago #4521", "Cheque N° 001234".
  //    Se revisan TODAS las coincidencias: la primera puede ser una palabra ("DOCUMENTO FICTICIO").
  // \b: "folio" no encuentra "portafolio", ni "ref" "preferencia"
  const etiqueta = String.raw`\b(?:factura|cotizaci[oó]n|proforma|pedido|nota\s+de\s+(?:cr[eé]dito|d[eé]bito)|orden(?:\s+de\s+compra)?|recibo(?:\s+de\s+pago)?|cheque|transferencia|contrato|acta|documento|ref(?:erencia|\.)|folio|correlativo|expediente|p[oó]liza|c[oó]digo\s+de\s+documento|n[úu]mero|n[úu]m\.|no\.|n[°º])`;
  // entre la etiqueta y el numero puede haber un simbolo que el OCR leyo mal ("N°" -> "9")
  // varias etiquetas seguidas cuentan como una sola: "No. documento:", "Número de documento:"
  const patron = new RegExp(
    String.raw`(?:${etiqueta}\s*(?:de\s+)?)+(?:no\.?|n[°º]|n[úu]mero|#)?\s*[:.#]?\s*(?:\S{1,2}\s+)?([A-Z0-9][A-Z0-9/-]{2,29})\b`,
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
    .split(/\s+(?:con\s+)?R\.?\s?T\.?\s?N\b/i)[0] // "Empresa X con RTN 0801..." 
    .trim()
    .slice(0, 150);
}

/** ¿Ese texto es nuestra propia empresa? (por su RTN o por su nombre) */
function esPropio(renglon: string, propio?: string, nombrePropio?: string): boolean {
  if (propio && soloDigitos(renglon).includes(propio)) return true;
  if (nombrePropio) {
    const simple = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const n = simple(nombrePropio);
    if (n.length >= 4 && simple(renglon).includes(n)) return true;
  }
  return false;
}

/**
 * 1º las etiquetas que agregó el ADMIN ("Arrendador", "Entre las partes")
 * 2º las de siempre: "Cliente:", "Proveedor:"...
 * En los dos casos se salta el renglón que sea de NUESTRA empresa.
 */
function nombre(t: string, propio?: string, opciones: OpcionesLectura = {}): string | undefined {
  for (const { valor, renglon } of valoresTrasEtiquetas(t, opciones.etiquetas?.nombre ?? [])) {
    const limpio = limpiarNombre(valor);
    if (limpio.length >= 2 && !esPropio(limpio, propio, opciones.nombrePropio) && !esPropio(renglon, propio)) {
      return limpio;
    }
  }
  const patron = new RegExp(
    String.raw`(?:cliente|proveedor|raz[oó]n\s+social|beneficiario|p[áa]guese\s+a(?:\s+la\s+orden\s+de)?|recib(?:imos|ido)\s+de|señor(?:es)?|nombre)\s*:\s*(.+?)${FIN}`,
    'gim',
  );
  for (const m of t.matchAll(patron)) {
    const inicio = t.lastIndexOf('\n', m.index) + 1;
    const finLinea = t.indexOf('\n', m.index);
    const renglon = t.slice(inicio, finLinea === -1 ? undefined : finLinea);
    if (esPropio(renglon, propio)) continue; // somos nosotros
    const limpio = limpiarNombre(m[1]);
    if (limpio.length >= 2 && !esPropio(limpio, undefined, opciones.nombrePropio)) return limpio;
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
function emisor(t: string, propio?: string, nombrePropio?: string): string | undefined {
  const renglones = t.split('\n').map((r) => r.trim());
  for (let i = 0; i < Math.min(renglones.length, 8); i++) {
    const r = renglones[i];
    if (!RAZON_SOCIAL.test(r) || /\d{3}/.test(r) || /:/.test(r)) continue;
    const debajo = soloDigitos(renglones.slice(i + 1, i + 3).join(' '));
    if (propio && debajo.includes(propio)) continue;
    if (esPropio(r, undefined, nombrePropio)) continue; // somos nosotros
    return r.slice(0, 150);
  }
  return undefined;
}

// "Inmobiliaria Ficticia S.A.", "EMPRESA X S. DE R.L.", "Comercial Y, S.A. de C.V."
const EMPRESA_EN_TEXTO =
  /([A-Za-zÁÉÍÓÚÑáéíóúñ0-9&.'-]+(?:\s+[A-Za-zÁÉÍÓÚÑáéíóúñ0-9&.'-]+){0,8}?),?\s+(S\.?\s?A\.?(?:\s+de\s+C\.?\s?V\.?)?|S\.?\s+de\s+R\.?\s?L\.?|Ltda\.?|C[ií]a\.?(?:\s+Ltda\.?)?)(?=[\s,;:)]|$)/gi;
const CONECTORES = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e', '&']);

/**
 * Empresas (con su terminación legal) en CUALQUIER renglón, que no sean la nuestra.
 * Del texto que va antes de "S.A." solo se toman las palabras con mayúscula inicial
 * ("Entre las partes INMOBILIARIA FICTICIA S.A." -> "INMOBILIARIA FICTICIA S.A.").
 * Gana la que tiene un RTN en su renglón o en el siguiente (que no sea el nuestro); si no, la primera.
 */
function empresaEnTexto(t: string, propio?: string, nombrePropio?: string): string | undefined {
  const renglones = t.split('\n');
  let primera: string | undefined;
  for (let i = 0; i < renglones.length; i++) {
    for (const m of renglones[i]!.matchAll(EMPRESA_EN_TEXTO)) {
      // de atrás hacia adelante: palabras con mayúscula inicial (o números, o "de", "y"...)
      const palabras = m[1]!.split(/\s+/);
      const nombreEmpresa: string[] = [];
      for (let k = palabras.length - 1; k >= 0; k--) {
        const p = palabras[k]!;
        if (/^[A-ZÁÉÍÓÚÑ0-9&]/.test(p) || CONECTORES.has(p.toLowerCase())) nombreEmpresa.unshift(p);
        else break;
      }
      while (nombreEmpresa.length && CONECTORES.has(nombreEmpresa[0]!.toLowerCase())) nombreEmpresa.shift();
      if (nombreEmpresa.length === 0) continue;
      const completo = `${nombreEmpresa.join(' ')} ${m[2]}`.replace(/\s+/g, ' ').trim().slice(0, 150);
      if (esPropio(completo, undefined, nombrePropio)) continue;

      // ¿tiene un RTN cerca (que no sea el nuestro)?
      const cerca = `${renglones[i]} ${renglones[i + 1] ?? ''}`;
      const rtnCerca = /R\.?\s?T\.?\s?N\.?\s*:?\s*(\d{4}[-\s]?\d{4}[-\s]?\d{6})/i.exec(cerca)?.[1];
      if (rtnCerca && soloDigitos(rtnCerca) !== propio) return completo;
      primera ??= completo;
    }
  }
  return primera;
}

export function interpretarDocumento(texto: string, opciones: OpcionesLectura = {}): ResultadoLectura {
  const t = texto.replace(/\r/g, '');
  const propio = opciones.rtnPropio ? soloDigitos(opciones.rtnPropio) : undefined;
  const etiquetas = opciones.etiquetas ?? SIN_ETIQUETAS;
  const advertencias: string[] = [];

  const campos: DatosLeidos = {
    numeroDocumento: numero(t, etiquetas.numero),
    rtn: rtn(t, propio),
    // 1º etiquetas (las del ADMIN y las de siempre); 2º quien emite el documento (arriba);
    // 3º cualquier empresa del texto (S.A., S. de R.L.), mejor si tiene RTN al lado. Nunca la nuestra.
    nombre: nombre(t, propio, opciones) ?? emisor(t, propio, opciones.nombrePropio) ?? empresaEnTexto(t, propio, opciones.nombrePropio),
    fechaDocumento: normalizarFecha(
      // 1º las etiquetas del ADMIN ("Fecha de firma"); 2º "Fecha:"/"Emisión:"; 3º la primera fecha del documento
      valoresTrasEtiquetas(t, etiquetas.fecha)
        .map(({ valor }) => buscar(valor, new RegExp(FECHA)))
        .find(Boolean) ??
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