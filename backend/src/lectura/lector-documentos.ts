// Lee el texto de CUALQUIER documento (factura, orden de compra, recibo, contrato...)
// y SUGIERE los datos esenciales para encontrarlo después.
// Funciones puras: reciben texto, devuelven datos. No guardan ni registran nada.

export interface DatosLeidos {
  numeroDocumento?: string;
  rtn?: string; // 14 dígitos
  nombre?: string; // cliente, proveedor o beneficiario
  fechaDocumento?: string; // aaaa-mm-dd
}

export interface ResultadoLectura {
  campos: DatosLeidos;
  advertencias: string[];
}

// Un valor termina donde empiezan 2+ espacios, otra etiqueta ("Vendedor:", "RTN:") o el fin de línea.
// (el OCR a veces agrega un símbolo suelto antes de la etiqueta: "+RTN:")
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
  // 1. Formato de factura del SAR: 000-001-01-00012345
  const sar = buscar(t, /\b(\d{3}-\d{3}-\d{2}-\d{8})\b/);
  if (sar) return sar;
  // 2. Después de una etiqueta: "Orden de compra No. OC-2026-15", "Recibo de pago #4521", "Cheque N° 001234".
  //    Se revisan TODAS las coincidencias: la primera puede ser una palabra ("DOCUMENTO FICTICIO").
  const etiqueta = String.raw`(?:factura|orden(?:\s+de\s+compra)?|recibo(?:\s+de\s+pago)?|cheque|transferencia|contrato|acta|documento|referencia|n[úu]mero|no\.|n[°º])`;
  const patron = new RegExp(
    String.raw`${etiqueta}\s*(?:no\.?|n[°º]|n[úu]mero|#)?\s*[:.#]?\s*([A-Z0-9][A-Z0-9/-]{2,29})\b`,
    'gi',
  );
  for (const m of t.matchAll(patron)) {
    // Debe tener al menos un dígito (si no, es una palabra: "Factura Comercial")
    if (/\d/.test(m[1])) return m[1].toUpperCase();
  }
  return undefined;
}

export function interpretarDocumento(texto: string): ResultadoLectura {
  const t = texto.replace(/\r/g, '');
  const advertencias: string[] = [];

  const campos: DatosLeidos = {
    numeroDocumento: numero(t),
    rtn: buscar(t, /R\.?\s?T\.?\s?N\.?\s*:?\s*(\d{4}[-\s]?\d{4}[-\s]?\d{6})\b/i)?.replace(/[-\s]/g, ''),
    nombre: buscar(
      t,
      new RegExp(
        String.raw`(?:cliente|proveedor|raz[oó]n\s+social|beneficiario|p[áa]guese\s+a(?:\s+la\s+orden\s+de)?|recib(?:imos|ido)\s+de|señor(?:es)?|nombre)\s*:\s*(.+?)${FIN}`,
        'im',
      ),
    ),
    fechaDocumento: normalizarFecha(
      // Primero la fecha con etiqueta; si no hay, la primera fecha del documento
      buscar(t, new RegExp(String.raw`(?:fecha(?:\s+de\s+emisi[oó]n)?|emisi[oó]n)\s*:?\s*${FECHA}`, 'i')) ??
        buscar(t, new RegExp(FECHA)),
    ),
  };

  for (const k of Object.keys(campos) as (keyof DatosLeidos)[]) {
    if (campos[k] === undefined) delete campos[k];
  }
  if (campos.nombre && campos.nombre.length > 150) campos.nombre = campos.nombre.slice(0, 150);
  if (Object.keys(campos).length === 0) {
    advertencias.push('No se reconoció ningún dato. Llénelos a mano.');
  }
  return { campos, advertencias };
}