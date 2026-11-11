/*
 * Diagnóstico de la lectura automática, SIN mostrar datos reales.
 *
 * Uso (en la carpeta backend, después de `npm run build`):
 *   node herramientas/diagnostico-lectura.cjs "C:\ruta\a\la\factura.pdf"
 *
 * Muestra la FORMA del texto: las letras se cambian por x/X y los números por 9.
 * Solo se dejan visibles las etiquetas comunes (Factura, RTN, Fecha, Cliente...).
 * Así se puede compartir la salida sin revelar nombres, RTN ni montos.
 * El archivo nunca sale de tu computadora.
 */
const { readFileSync } = require('node:fs');
const { join, resolve } = require('node:path');

const DIST = process.env.DIST ?? join(__dirname, '..', 'dist');
const { extraerTextoPdf, renderizarPaginas } = require(join(DIST, 'lectura', 'texto-pdf.js'));
const { interpretarDocumento } = require(join(DIST, 'lectura', 'lector-documentos.js'));

// Palabras que SÍ se pueden ver (son etiquetas, no datos)
const ETIQUETAS = new Set(
  ('factura facturas fac no n° nº nro num numero número rtn r.t.n cai fecha emision emisión vence vencimiento ' +
    'cliente proveedor razon razón social nombre señor señores sr sres total subtotal isv impuesto orden compra ' +
    'recibo documento referencia lugar direccion dirección telefono teléfono tel correo rango autorizado desde hasta ' +
    'limite límite original copia contado credito crédito vendedor sucursal moneda lps hnl usd de del la el a y para ' +
    'pago condicion condición codigo código cantidad descripcion descripción precio valor exento gravado descuento')
    .split(' '),
);

function enmascarar(linea) {
  return linea
    .split(/(\s+)/)
    .map((pieza) => {
      const limpia = pieza.toLowerCase().replace(/[:.,#;()]+$/g, '').replace(/^[:.,#;()]+/g, '');
      if (ETIQUETAS.has(limpia)) return pieza;
      return pieza.replace(/[0-9]/g, '9').replace(/\p{Lu}/gu, 'X').replace(/\p{Ll}/gu, 'x');
    })
    .join('');
}

function forma(valor) {
  return valor ? enmascarar(String(valor)) : '(no encontrado)';
}

async function ocr(imagenes) {
  const { createWorker } = require('tesseract.js');
  const langPath = join(process.cwd(), 'node_modules', '@tesseract.js-data', 'spa', '4.0.0_best_int');
  const trabajador = await createWorker('spa', 1, { langPath, cacheMethod: 'none', gzip: true });
  try {
    const textos = [];
    for (const img of imagenes) textos.push((await trabajador.recognize(img)).data.text);
    return textos.join('\n');
  } finally {
    await trabajador.terminate();
  }
}

(async () => {
  const ruta = process.argv[2];
  if (!ruta) {
    console.log('Uso: node herramientas/diagnostico-lectura.cjs "ruta del archivo"');
    process.exit(1);
  }
  const contenido = readFileSync(resolve(ruta));
  const esPdf = contenido.subarray(0, 5).toString('latin1') === '%PDF-';

  let texto = '';
  let origen = '';
  if (esPdf) {
    texto = await extraerTextoPdf(contenido);
    const caracteres = texto.replace(/\s/g, '').length;
    console.log(`\n1) El PDF trae texto por dentro: ${caracteres} caracteres`);
    if (caracteres >= 20) {
      origen = 'texto del PDF';
      // ¿Texto "basura"? (fuentes sin tabla de caracteres: el PDF se ve bien pero el texto no sirve)
      const raros = (texto.match(/[^\p{L}\p{N}\s.,:;\-/#°º()%$&@'"+*]/gu) ?? []).length;
      console.log(`   Caracteres raros: ${raros} (${Math.round((raros / caracteres) * 100)}%)`);
    } else {
      console.log('   -> Es un PDF ESCANEADO (solo imagen). Se usa OCR...');
      texto = await ocr(await renderizarPaginas(contenido, 3));
      origen = 'OCR';
    }
  } else {
    console.log('\n1) Es una imagen. Se usa OCR...');
    texto = await ocr([contenido]);
    origen = 'OCR';
  }

  console.log(`\n2) Forma del texto (${origen}), primeras 40 líneas:\n`);
  texto
    .split('\n')
    .filter((l) => l.trim())
    .slice(0, 40)
    .forEach((l, i) => console.log(`${String(i + 1).padStart(2)} | ${enmascarar(l)}`));

  const { campos } = interpretarDocumento(texto);
  console.log('\n3) Lo que encontró el lector (enmascarado):');
  console.log(`   número : ${forma(campos.numeroDocumento)}`);
  console.log(`   RTN    : ${forma(campos.rtn)}`);
  console.log(`   nombre : ${forma(campos.nombre)}`);
  console.log(`   fecha  : ${campos.fechaDocumento ? 'sí (9999-99-99)' : '(no encontrado)'}`);
  console.log('\nRevisa que la salida no tenga datos reales antes de compartirla.\n');
})().catch((e) => {
  console.error('Error:', e.name, e.message);
  process.exit(1);
});
