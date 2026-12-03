import { createInterface } from 'node:readline/promises';
import fuenteDatos from '../database/data-source';
import {
  cifrarContrasena,
  contrasenaValida,
  MAX_CONTRASENA,
  MENSAJE_CONTRASENA,
  MIN_CONTRASENA,
} from '../usuarios/contrasenas';
import { preguntarOculto } from './terminal';

async function principal() {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const correo = (await rl.question('Correo del usuario: '))
    .trim()
    .toLowerCase();
  rl.close();

  const contrasena = await preguntarOculto(
    `Nueva contraseña (${MIN_CONTRASENA}-${MAX_CONTRASENA} caracteres, con letra y número): `,
  );
  const confirmacion = await preguntarOculto('Repite la nueva contraseña: ');

  if (contrasena !== confirmacion)
    throw new Error('Las contraseñas no coinciden');
  // misma regla que la API: largo, al menos una letra y un número
  if (!contrasenaValida(contrasena)) throw new Error(MENSAJE_CONTRASENA);

  const hash = await cifrarContrasena(contrasena);

  await fuenteDatos.initialize();
  try {
    const [filas] = await fuenteDatos.query(
      `UPDATE usuarios SET password_hash = $1 WHERE correo = $2 RETURNING id`,
      [hash, correo],
    );
    console.log(
      filas.length
        ? `✅ Contraseña actualizada para ${correo}`
        : `⚠️ No existe un usuario con ${correo}`,
    );
  } finally {
    await fuenteDatos.destroy();
  }
}

principal().catch((error: Error) => {
  console.error(`❌ ${error.message}`);
  process.exit(1);
});