import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tomarLote } from '../src/lib/documentos.ts';

const MB = 1024 * 1024;
const lotes = (pesos) => {
  let cola = pesos.map((size) => ({ archivo: { size } }));
  const salida = [];
  while (cola.length > 0) {
    const lote = tomarLote(cola);
    assert.ok(lote.length > 0, 'un lote vacío dejaría la subida en un bucle sin fin');
    salida.push(lote.map((f) => f.archivo.size));
    cola = cola.slice(lote.length);
  }
  return salida;
};

test('cada lote lleva hasta 10 archivos y 20 MB, en orden y sin perder ninguno', () => {
  assert.deepEqual(lotes(Array(23).fill(1)).map((l) => l.length), [10, 10, 3]);
  assert.deepEqual(lotes(Array(10).fill(5 * MB)).map((l) => l.length), [4, 4, 2]);
  assert.deepEqual(lotes([1, 20 * MB, 20 * MB, 1]), [[1], [20 * MB], [20 * MB], [1]]);
});
