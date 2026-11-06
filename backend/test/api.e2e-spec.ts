import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

process.loadEnvFile('.env');

// ---------- Utilidades ----------

function variable(nombre: string): string {
  const valor = process.env[nombre];
  if (!valor) throw new Error(`Falta ${nombre} en backend/.env`);
  return valor;
}

const URL_BASE = variable('E2E_URL');
const ADMIN_CORREO = variable('E2E_ADMIN_CORREO');
const ADMIN_CONTRASENA = readFileSync(
  resolve(process.cwd(), variable('E2E_ADMIN_CONTRASENA_FILE')),
  'utf8',
).trim();

// un "navegador" minimo: guarda la cookie de sesion y la manda en cada peticion
class Cliente {
  private cookie = '';

  async pedir(metodo: string, ruta: string, cuerpo?: unknown) {
    const headers: Record<string, string> = {};
    if (cuerpo !== undefined) headers['Content-Type'] = 'application/json';
    if (this.cookie) headers['Cookie'] = this.cookie;

    const respuesta = await fetch(URL_BASE + ruta, {
      method: metodo,
      headers,
      body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
    });

    const nuevaCookie = respuesta.headers
      .getSetCookie()
      .find((c) => c.startsWith('sgd.sid='));
    if (nuevaCookie) this.cookie = nuevaCookie.split(';')[0];

    const texto = await respuesta.text();
    return {
      status: respuesta.status,
      cuerpo: texto ? JSON.parse(texto) : null,
    };
  }

  login(correo: string, contrasena: string) {
    return this.pedir('POST', '/auth/login', { correo, contrasena });
  }
}

// datos aleatorios: cada ejecucion usa usuarios nuevos, sin contrasenas fijas
const sufijo = Date.now();
const claveAleatoria = () => randomBytes(18).toString('base64url');

// ---------- Pruebas ----------

describe('API de punta a punta', () => {
  const admin = new Cliente();
  const usuarioA = new Cliente();
  const usuarioB = new Cliente();
  let idA = '';
  let idB = '';

  beforeAll(async () => {
    // El admin de pruebas entra y crea dos usuarios temporales
    const r = await admin.login(ADMIN_CORREO, ADMIN_CONTRASENA);
    if (r.status !== 200)
      throw new Error(
        `No se pudo iniciar sesión como admin de pruebas (${r.status})`,
      );

    const claveA = claveAleatoria();
    const claveB = claveAleatoria();

    const c1 = await admin.pedir('POST', '/usuarios', {
      correo: `e2e-a-${sufijo}@prueba.local`,
      nombre: 'E2E Usuario A',
      rol: 'USUARIO',
      contrasena: claveA,
    });
    const c2 = await admin.pedir('POST', '/usuarios', {
      correo: `e2e-b-${sufijo}@prueba.local`,
      nombre: 'E2E Usuario B',
      rol: 'USUARIO',
      contrasena: claveB,
    });
    // si falla, Jest muestra tambien el mensaje del backend
    expect({ status: c1.status, cuerpo: c1.cuerpo }).toMatchObject({ status: 201 });
    expect({ status: c2.status, cuerpo: c2.cuerpo }).toMatchObject({ status: 201 });
    idA = c1.cuerpo.id;
    idB = c2.cuerpo.id;

    await usuarioA.login(`e2e-a-${sufijo}@prueba.local`, claveA);
    await usuarioB.login(`e2e-b-${sufijo}@prueba.local`, claveB);
  });

  afterAll(async () => {
    // no se borra nada: los usuarios temporales se desactivan
    if (idA) await admin.pedir('PATCH', `/usuarios/${idA}`, { activo: false });
    if (idB) await admin.pedir('PATCH', `/usuarios/${idB}`, { activo: false });
  });

  describe('sin sesión', () => {
    const anonimo = new Cliente();

    it('/health es público', async () => {
      expect((await anonimo.pedir('GET', '/health')).status).toBe(200);
    });

    it('las facturas exigen iniciar sesión (401)', async () => {
      const r = await anonimo.pedir('GET', '/facturas-por-cobrar');
      expect(r.status).toBe(401);
      expect(r.cuerpo.idPeticion).toBeDefined();
    });

    it('una contraseña incorrecta da 401 con mensaje genérico', async () => {
      const r = await anonimo.login(ADMIN_CORREO, 'clave-equivocada-123');
      expect(r.status).toBe(401);
      expect(r.cuerpo.message).toBe('Correo o contraseña incorrectos');
    });
  });

  describe('rol USUARIO', () => {
    it('puede buscar facturas', async () => {
      expect((await usuarioA.pedir('GET', '/facturas-por-cobrar')).status).toBe(200);
    });

    it('puede ver los tipos de documento', async () => {
      expect((await usuarioB.pedir('GET', '/tipos-documento')).status).toBe(200);
    });

    it('no puede crear tipos de documento (403)', async () => {
      const r = await usuarioA.pedir('POST', '/tipos-documento', {
        codigo: 'E2E',
        nombre: 'No debe crearse',
      });
      expect(r.status).toBe(403);
    });

    it('no puede administrar usuarios (403)', async () => {
      expect((await usuarioA.pedir('GET', '/usuarios')).status).toBe(403);
    });
  });

  describe('rol ADMIN', () => {
    it('lista usuarios sin exponer contraseñas ni hashes', async () => {
      const r = await admin.pedir('GET', '/usuarios');
      expect(r.status).toBe(200);
      const texto = JSON.stringify(r.cuerpo);
      expect(texto).not.toContain('passwordHash');
      expect(texto).not.toContain('scrypt$');
    });

    it('no puede quitarse su propio rol de administrador (400)', async () => {
      const yo = await admin.pedir('GET', '/auth/yo');
      const r = await admin.pedir('PATCH', `/usuarios/${yo.cuerpo.id}`, {
        rol: 'USUARIO',
      });
      expect(r.status).toBe(400);
    });

    it('rechaza campos que no existen en el DTO (400)', async () => {
      const r = await admin.pedir('PATCH', `/usuarios/${idA}`, {
        correo: 'otro@prueba.local',
      });
      expect(r.status).toBe(400);
    });

    it('al cambiar el rol de un usuario, su sesión se cierra', async () => {
      expect((await usuarioA.pedir('GET', '/auth/yo')).status).toBe(200);

      // solo hay dos roles: se cambia a ADMIN (al final se desactiva en afterAll)
      await admin.pedir('PATCH', `/usuarios/${idA}`, { rol: 'ADMIN' });

      expect((await usuarioA.pedir('GET', '/auth/yo')).status).toBe(401);
    });

    it('la auditoría registró los inicios de sesión', async () => {
      const r = await admin.pedir('GET', '/auditoria?porPagina=100');
      expect(r.status).toBe(200);
      const acciones = (r.cuerpo as { datos: { accion: string }[] }).datos.map(
        (x) => x.accion,
      );
      expect(acciones).toContain('LOGIN_OK');
      expect(acciones).toContain('USUARIO_CREADO');
    });
  });
});