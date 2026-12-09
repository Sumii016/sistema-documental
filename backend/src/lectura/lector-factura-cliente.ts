import type { DatosLeidos, ResultadoLectura } from './lector-documentos';

/** Además de los 4 datos de siempre, la factura de cliente trae estos */
export interface DatosFacturaCliente extends DatosLeidos {
  codigoCliente?: string;
  vendedor?: string;
  tipoVenta?: string;
  ordenCompra?: string;
}

// Lector EXACTO para las facturas que EMITE la empresa (Facturas Cliente).
// Las genera siempre el mismo sistema, con el mismo formato:
//
//   Factura No: 000-001-01-00012345        ...   Día   Mes   Año
//                                                 05    11    2026      <- la fecha va en 3 columnas
//   Código de cliente      Nombre                     RTN
//   0000000000001          TALLER FICTICIO S.A.       08011999000202    <- el cliente
//   Vendido por            Tipo de venta              Orden de compra
//   NOMBRE DEL VENDEDOR    CONTADO                    OC-2026-0215      <- la OC puede no venir
//
// OJO: arriba también vienen el RTN de la empresa y el "Rango autorizado: Desde ... Hasta ...",
// que tienen el MISMO formato de número de factura. Por eso aquí se busca por ETIQUETA, nunca
// "el primer número que parezca factura".
// Función pura: recibe texto, devuelve datos. No guarda ni registra nada (el texto es de clientes).

// "Factura No: 000-001-01-00012345" o "Factura No: 02800101-00000436" (las 3 primeras partes juntas)
const NUMERO = /Factura\s*N[oº°]\.?\s*:?\s*(\d{3}-?\d{3}-?\d{2}-\d{8})/i;
const ENCABEZADO_FECHA = /\bD[ií]a\b.*\bMes\b.*\bA[ñn]o\b/i;
const ENCABEZADO_CLIENTE = /C[óo]digo\s+de\s+cliente.*\bNombre\b/i;
const ENCABEZADO_VENTA = /Vendido\s+por.*Tipo\s+de\s+venta/i;
const RTN = /^\d{4}-?\d{4}-?\d{6}$/;

function fechaValida(d: number, m: number, a: number): string | undefined {
  const f = new Date(Date.UTC(a, m - 1, d));
  if (f.getUTCFullYear() !== a || f.getUTCMonth() !== m - 1 || f.getUTCDate() !== d) return undefined;
  return `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function interpretarFacturaCliente(
  texto: string,
  opciones: { rtnPropio?: string } = {},
): ResultadoLectura {
  const lineas = texto.replace(/\r/g, '').split('\n');
  const rtnPropio = opciones.rtnPropio?.replace(/\D/g, '');
  const campos: DatosFacturaCliente = {};
  const advertencias: string[] = [];

  // 1. Número: solo el que va después de "Factura No"
  for (const l of lineas) {
    const m = NUMERO.exec(l);
    if (m) {
      campos.numeroDocumento = m[1];
      break;
    }
  }

  // 2. Fecha: debajo del encabezado "Día  Mes  Año", la línea que termina en esos 3 números
  const iFecha = lineas.findIndex((l) => ENCABEZADO_FECHA.test(l));
  if (iFecha >= 0) {
    for (const l of lineas.slice(iFecha + 1, iFecha + 3)) {
      const m = /(\d{1,2})\s+(\d{1,2})\s+(\d{4})\s*$/.exec(l);
      if (m) {
        campos.fechaDocumento = fechaValida(+m[1]!, +m[2]!, +m[3]!);
        break;
      }
    }
  }

  // 3. Cliente: la línea de abajo de "Código de cliente  Nombre  RTN".
  //    Las columnas se separan con 2+ espacios: [código, nombre, rtn?]
  const iCliente = lineas.findIndex((l) => ENCABEZADO_CLIENTE.test(l));
  if (iCliente >= 0) {
    const valores = (lineas[iCliente + 1] ?? '').trim().split(/\s{2,}/).filter(Boolean);
    if (valores.length >= 2) {
      if (/^[A-Za-z0-9-]{1,30}$/.test(valores[0]!)) campos.codigoCliente = valores[0];
      let resto = valores.slice(1); // sin el código de cliente
      const ultimo = resto[resto.length - 1]!;
      if (RTN.test(ultimo)) {
        const rtn = ultimo.replace(/-/g, '');
        if (rtn !== rtnPropio) campos.rtn = rtn; // nunca el de la empresa
        resto = resto.slice(0, -1);
      }
      const nombre = resto.join(' ').trim();
      if (nombre.length >= 2) campos.nombre = nombre.slice(0, 150);
    }
  }

  // 4. Venta: debajo de "Vendido por  Tipo de venta  Orden de compra".
  //    Entre el encabezado y los datos puede colarse un sello suelto ("ORIGINAL", "COPIA"):
  //    se toma la primera de las 3 líneas siguientes que tenga 2+ columnas.
  //    La orden de compra puede faltar; se distingue porque lleva números (el tipo de venta no).
  const iVenta = lineas.findIndex((l) => ENCABEZADO_VENTA.test(l));
  if (iVenta >= 0) {
    const candidatas = lineas.slice(iVenta + 1, iVenta + 4).map((l) => l.trim()).filter(Boolean);
    const hasta = candidatas.findIndex((l) => /cantidad|descripci/i.test(l));
    const utiles = (hasta >= 0 ? candidatas.slice(0, hasta) : candidatas).filter(
      (l) => !/^(ORIGINAL|COPIA)\b/i.test(l),
    );
        // Normalmente los datos van en UNA línea; pero si el vendedor es largo, el lector de PDF
    // puede poner el tipo de venta un poco más abajo, en OTRA línea: se juntan las 2 primeras.
    const linea = utiles.find((l) => l.split(/\s{2,}/).length >= 2);
    const valores = (linea ? [linea] : utiles.slice(0, 2)).flatMap((l) => l.split(/\s{2,}/).filter(Boolean));
    if (valores[0] && valores[0].length >= 2) campos.vendedor = valores[0].slice(0, 100);
    for (const v of valores.slice(1)) {
      if (/\d/.test(v)) campos.ordenCompra ??= v.slice(0, 50);
      else campos.tipoVenta ??= v.toUpperCase().slice(0, 40);
    }
    // Último recurso: "Contado" o "Crédito" en cualquiera de esas líneas
    if (!campos.tipoVenta) {
      const m = /\b(contado|cr[eé]dito)\b/i.exec(utiles.join(' '));
      if (m) campos.tipoVenta = m[1]!.toUpperCase();
    }
  }

  if (!campos.numeroDocumento) advertencias.push('No se encontró "Factura No". Revisa que sea una factura de cliente.');
  if (!campos.rtn) advertencias.push('La factura no trae RTN del cliente (puede ser consumidor final).');
  return { campos, advertencias };
}