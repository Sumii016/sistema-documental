// '2026-10-01' → '01/10/2026'
export function fecha(iso: string): string {
  const [a, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
}

// '2026-10-29T18:05:00Z' → '29/10/2026 12:05' (hora local)
export function fechaHora(iso: string): string {
  return new Date(iso).toLocaleString('es-HN', { dateStyle: 'short', timeStyle: 'short' });
}

// '1150.00' + 'HNL' → 'L 1,150.00'
export function dinero(valor: string, moneda: string): string {
  const simbolo = moneda === 'HNL' ? 'L' : moneda;
  const numero = Number(valor).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${simbolo} ${numero}`;
}

const EXTENSIONES: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
};

// 'factura-000-001-01-00010001.pdf' segun el tipo real del archivo
export function nombreArchivo(numero: string, tipo: string): string {
  return `factura-${numero}.${EXTENSIONES[tipo] ?? 'pdf'}`;
}