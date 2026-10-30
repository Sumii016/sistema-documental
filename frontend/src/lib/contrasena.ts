// sin letras que se confunden (I, l, O, 0, 1) para que sea facil de dictar
const CARACTERES = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%*-_';

// usa el generador aleatorio criptografico del navegador (no Math.random)
export function generarContrasena(largo = 16): string {
  const valores = new Uint32Array(largo);
  crypto.getRandomValues(valores);
  return Array.from(valores, (v) => CARACTERES[v % CARACTERES.length]).join('');
}