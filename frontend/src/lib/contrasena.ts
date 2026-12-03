// Igual que el backend (usuarios/contrasenas.ts): si cambias la regla allá, cámbiala aquí
export const MIN_CONTRASENA = 4;
export const MAX_CONTRASENA = 128;
/** al menos una letra (también con tilde o ñ) y un número */
export const PATRON_CONTRASENA = /^(?=.*\p{L})(?=.*\d).+$/su;
export const REGLA_CONTRASENA = `Mínimo ${MIN_CONTRASENA} caracteres, con al menos una letra y un número.`;

export function contrasenaValida(c: string): boolean {
  return c.length >= MIN_CONTRASENA && c.length <= MAX_CONTRASENA && PATRON_CONTRASENA.test(c);
}

// sin letras que se confunden (I, l, O, 0, 1) para que sea facil de dictar
const CARACTERES = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%*-_';

// usa el generador aleatorio criptografico del navegador (no Math.random)
// se repite hasta que cumpla la regla (letra y número): casi siempre a la primera
export function generarContrasena(largo = 16): string {
  for (;;) {
    const valores = new Uint32Array(largo);
    crypto.getRandomValues(valores);
    const c = Array.from(valores, (v) => CARACTERES[v % CARACTERES.length]).join('');
    if (contrasenaValida(c)) return c;
  }
}