import { randomBytes, randomUUID } from 'node:crypto';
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

// Un "navegador" mínimo: guarda la cookie de sesión y la manda en cada petición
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

    // Los archivos (PDF, imágenes) no son JSON: solo se lee el JSON
    const esJson = respuesta.headers.get('content-type')?.includes('application/json');
    const texto = esJson ? await respuesta.text() : '';
    if (!esJson) await respuesta.arrayBuffer();
    return {
      status: respuesta.status,
      cuerpo: texto ? JSON.parse(texto) : null,
    };
  }

  /** Sube un archivo como lo hace el navegador (multipart/form-data) */
  async subir(ruta: string, campos: Record<string, string>, contenido: Buffer, nombre: string) {
    const formulario = new FormData();
    for (const [clave, valor] of Object.entries(campos)) formulario.append(clave, valor);
    formulario.append('archivo', new Blob([new Uint8Array(contenido)]), nombre);

    const respuesta = await fetch(URL_BASE + ruta, {
      method: 'POST',
      headers: this.cookie ? { Cookie: this.cookie } : {},
      body: formulario,
    });
    const texto = await respuesta.text();
    return { status: respuesta.status, cuerpo: texto ? JSON.parse(texto) : null };
  }

  /** Carga masiva: varios archivos en el campo "archivos" (como el navegador) */
  async subirVarios(ruta: string, campos: Record<string, string>, archivos: { contenido: Buffer; nombre: string }[]) {
    const formulario = new FormData();
    for (const [clave, valor] of Object.entries(campos)) formulario.append(clave, valor);
    for (const a of archivos) formulario.append('archivos', new Blob([new Uint8Array(a.contenido)]), a.nombre);

    const respuesta = await fetch(URL_BASE + ruta, {
      method: 'POST',
      headers: this.cookie ? { Cookie: this.cookie } : {},
      body: formulario,
    });
    const texto = await respuesta.text();
    return { status: respuesta.status, cuerpo: texto ? JSON.parse(texto) : null };
  }

  login(correo: string, contrasena: string) {
    return this.pedir('POST', '/auth/login', { correo, contrasena });
  }
}

// Datos aleatorios: cada ejecución usa usuarios nuevos, sin contraseñas fijas
const sufijo = Date.now();
// + 'a1': la regla exige al menos una letra y un número, y el azar no siempre trae número
const claveAleatoria = () => `${randomBytes(18).toString('base64url')}a1`;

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
    // Si falla, Jest muestra también el mensaje del backend
    expect({ status: c1.status, cuerpo: c1.cuerpo }).toMatchObject({ status: 201 });
    expect({ status: c2.status, cuerpo: c2.cuerpo }).toMatchObject({ status: 201 });
    idA = c1.cuerpo.id;
    idB = c2.cuerpo.id;

    await usuarioA.login(`e2e-a-${sufijo}@prueba.local`, claveA);
    await usuarioB.login(`e2e-b-${sufijo}@prueba.local`, claveB);
  });

  afterAll(async () => {
    // No se borra nada: los usuarios temporales se desactivan
    if (idA) await admin.pedir('PATCH', `/usuarios/${idA}`, { activo: false });
    if (idB) await admin.pedir('PATCH', `/usuarios/${idB}`, { activo: false });
  });

  describe('sin sesión', () => {
    const anonimo = new Cliente();

    it('/health es público', async () => {
      expect((await anonimo.pedir('GET', '/health')).status).toBe(200);
    });

    it('los documentos exigen iniciar sesión (401)', async () => {
      const r = await anonimo.pedir('GET', '/documentos/buscar');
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
    it('puede buscar facturas (documentos tipo FAC)', async () => {
      expect((await usuarioA.pedir('GET', '/documentos/buscar?tipo=FAC')).status).toBe(200);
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

    it('no puede crear departamentos (403)', async () => {
      const r = await usuarioA.pedir('POST', '/departamentos', { nombre: 'No debe crearse' });
      expect(r.status).toBe(403);
    });
  });

  describe('departamentos y permisos', () => {
    let idDepto = '';
    let idGeneral = '';
    let idFactura = '';
    let idFac = 0; // submódulo Facturas Cliente
    let idFpr = 0; // submódulo Facturas Proveedores
    let tiposGeneralAntes: number[] = []; // para dejar General como estaba

    beforeAll(async () => {
      const d = await admin.pedir('POST', '/departamentos', { nombre: `E2E Depto ${sufijo}` });
      expect({ status: d.status, cuerpo: d.cuerpo }).toMatchObject({ status: 201 });
      idDepto = d.cuerpo.id;

      const todos = await admin.pedir('GET', '/departamentos');
      idGeneral =
        (todos.cuerpo as { id: string; nombre: string }[]).find((x) => x.nombre === 'General')
          ?.id ?? '';

       // La factura de prueba tiene que estar en General (B solo será miembro de General)
      const f = await admin.pedir('GET', `/documentos/buscar?tipo=FAC&departamentoId=${idGeneral}&porPagina=1`);
      idFactura = f.cuerpo.datos[0]?.id ?? '';

      const tipos = (await admin.pedir('GET', '/tipos-documento')).cuerpo as { id: number; codigo: string }[];
      idFac = tipos.find((t) => t.codigo === 'FAC')?.id ?? 0;
      idFpr = tipos.find((t) => t.codigo === 'FPR')?.id ?? 0;
      if (idGeneral) {
        const g = await admin.pedir('GET', `/departamentos/${idGeneral}/tipos`);
        tiposGeneralAntes = (g.cuerpo as { id: number }[]).map((t) => t.id);
      }
    });

    afterAll(async () => {
      // Dejar todo como estaba: B sale de General y el departamento de prueba se desactiva
      if (idGeneral && idB)
        await admin.pedir('DELETE', `/departamentos/${idGeneral}/miembros/${idB}`);
      if (idGeneral) await admin.pedir('PUT', `/departamentos/${idGeneral}/tipos`, { tipoIds: tiposGeneralAntes });
      if (idDepto) await admin.pedir('PATCH', `/departamentos/${idDepto}`, { activo: false });
    });

    it('sin departamentos no ve ninguna factura', async () => {
      const r = await usuarioA.pedir('GET', '/documentos/buscar?tipo=FAC');
      expect(r.status).toBe(200);
      expect(r.cuerpo.total).toBe(0);
    });

    it('una factura de otro departamento da 404, no 403', async () => {
      if (!idFactura) return; // la BD no tiene facturas de prueba
      expect((await usuarioA.pedir('GET', `/documentos/${idFactura}`)).status).toBe(404);
      expect((await usuarioA.pedir('GET', `/documentos/${idFactura}/archivo`)).status).toBe(404);
    });

    it('miembro sin permiso de descarga: puede ver (200) pero no descargar (403)', async () => {
      // B necesita el submódulo Facturas Cliente en General para ver la factura
      const g = await admin.pedir('PUT', `/departamentos/${idGeneral}/tipos`, {
        tipoIds: [...new Set([...tiposGeneralAntes, idFac])],
      });
      expect(g.status).toBe(200);
      const m = await admin.pedir('POST', `/departamentos/${idGeneral}/miembros`, {
        usuarioId: idB,
        puedeDescargar: false,
        tipoIds: [idFac],
      });
      expect(m.status).toBe(201);
      if (!idFactura) return;
      expect((await usuarioB.pedir('GET', `/documentos/${idFactura}/archivo`)).status).toBe(200);
      expect((await usuarioB.pedir('GET', `/documentos/${idFactura}/descarga`)).status).toBe(403);
    });

    it('el jefe agrega personas y cambia permisos, pero no nombra jefes', async () => {
      // ADMIN nombra jefe a B
      const j = await admin.pedir('POST', `/departamentos/${idDepto}/miembros`, {
        usuarioId: idB,
        esJefe: true,
      });
      expect(j.status).toBe(201);

      // B (jefe) agrega a A
      const a = await usuarioB.pedir('POST', `/departamentos/${idDepto}/miembros`, {
        usuarioId: idA,
      });
      expect(a.status).toBe(201);
      expect(a.cuerpo.puedeCrearCarpetas).toBe(false); // valor por defecto

      // B no puede hacer jefe a A
      const intento = await usuarioB.pedir('PATCH', `/departamentos/${idDepto}/miembros/${idA}`, {
        esJefe: true,
      });
      expect(intento.status).toBe(403);

      // B sí puede darle permiso de crear carpetas
      const p = await usuarioB.pedir('PATCH', `/departamentos/${idDepto}/miembros/${idA}`, {
        puedeCrearCarpetas: true,
      });
      expect(p.status).toBe(200);
      expect(p.cuerpo.puedeCrearCarpetas).toBe(true);
    });

    it('un miembro que no es jefe no administra el departamento (403)', async () => {
      expect((await usuarioA.pedir('GET', `/departamentos/${idDepto}/miembros`)).status).toBe(403);
    });

    it('un departamento ajeno da 404', async () => {
      // A no pertenece a General
      expect((await usuarioA.pedir('GET', `/departamentos/${idGeneral}/miembros`)).status).toBe(404);
    });

    it('"mios" muestra el departamento con los permisos que dio el jefe', async () => {
      const r = await usuarioA.pedir('GET', '/departamentos/mios');
      expect(r.status).toBe(200);
      expect(r.cuerpo).toContainEqual(
        expect.objectContaining({ id: idDepto, esJefe: false, puedeCrearCarpetas: true }),
      );
    });
    // ---------- Carpetas (en el departamento de prueba: B es jefe, A puede crear carpetas) ----------

    let idAnio = '';
    let idMes = '';

    it('un miembro con permiso crea carpetas y subcarpetas', async () => {
      const anio = await usuarioA.pedir('POST', '/carpetas', { departamentoId: idDepto, nombre: '2026' });
      expect({ status: anio.status, cuerpo: anio.cuerpo }).toMatchObject({ status: 201 });
      idAnio = anio.cuerpo.id;

      const mes = await usuarioA.pedir('POST', '/carpetas', {
        departamentoId: idDepto,
        padreId: idAnio,
        nombre: 'Noviembre',
      });
      expect(mes.status).toBe(201);
      idMes = mes.cuerpo.id;
    });

    it('no repite nombres en el mismo lugar (409) ni acepta / (400)', async () => {
      const repetida = await usuarioA.pedir('POST', '/carpetas', { departamentoId: idDepto, nombre: '2026' });
      expect(repetida.status).toBe(409);
      const conBarra = await usuarioA.pedir('POST', '/carpetas', { departamentoId: idDepto, nombre: 'a/b' });
      expect(conBarra.status).toBe(400);
    });

    it('al abrir una carpeta se ve la ruta completa', async () => {
      const r = await usuarioA.pedir(
        'GET',
        `/carpetas/contenido?departamentoId=${idDepto}&carpetaId=${idMes}`,
      );
      expect(r.status).toBe(200);
      expect(r.cuerpo.ruta.map((t: { nombre: string }) => t.nombre)).toEqual(['2026', 'Noviembre']);
    });

    it('las carpetas de otro departamento dan 404', async () => {
      const r = await usuarioA.pedir('GET', `/carpetas/contenido?departamentoId=${idGeneral}`);
      expect(r.status).toBe(404);
    });

    it('solo el jefe manda a la papelera; se van también las subcarpetas', async () => {
      expect((await usuarioA.pedir('DELETE', `/carpetas/${idAnio}`)).status).toBe(403);

      const r = await usuarioB.pedir('DELETE', `/carpetas/${idAnio}`);
      expect(r.status).toBe(200);
      expect(r.cuerpo.carpetas).toBe(2);

      const raiz = await usuarioA.pedir('GET', `/carpetas/contenido?departamentoId=${idDepto}`);
      expect(raiz.cuerpo.carpetas).toHaveLength(0);
      const dentro = await usuarioA.pedir(
        'GET',
        `/carpetas/contenido?departamentoId=${idDepto}&carpetaId=${idMes}`,
      );
      expect(dentro.status).toBe(404);
    });

    it('solo ADMIN restaura, y vuelve todo lo que se borró junto', async () => {
      expect((await usuarioB.pedir('POST', `/carpetas/${idAnio}/restaurar`)).status).toBe(403);

      const papelera = await admin.pedir('GET', `/carpetas/papelera?departamentoId=${idDepto}`);
      expect(papelera.cuerpo.map((c: { id: string }) => c.id)).toContain(idAnio);

      const r = await admin.pedir('POST', `/carpetas/${idAnio}/restaurar`);
      expect(r.status).toBe(201);
      expect(r.cuerpo.carpetas).toBe(2);

      const dentro = await usuarioA.pedir(
        'GET',
        `/carpetas/contenido?departamentoId=${idDepto}&carpetaId=${idMes}`,
      );
      expect(dentro.status).toBe(200);
    });

        // ---------- Mover carpetas ----------

    let idArchivo = '';
    const rutaDe = async (carpetaId: string) => {
      const r = await usuarioA.pedir(
        'GET',
        `/carpetas/contenido?departamentoId=${idDepto}&carpetaId=${carpetaId}`,
      );
      return r.cuerpo.ruta.map((t: { nombre: string }) => t.nombre);
    };

    it('el jefe mueve una carpeta a otra y la regresa', async () => {
      const a = await usuarioA.pedir('POST', '/carpetas', {
        departamentoId: idDepto,
        nombre: `E2E Archivo ${sufijo}`,
      });
      expect(a.status).toBe(201);
      idArchivo = a.cuerpo.id;

      const ida = await usuarioB.pedir('PATCH', `/carpetas/${idMes}/padre`, { padreId: idArchivo });
      expect({ status: ida.status, cuerpo: ida.cuerpo }).toMatchObject({ status: 200 });
      expect(ida.cuerpo.carpetas).toBe(1);
      expect(await rutaDe(idMes)).toEqual([`E2E Archivo ${sufijo}`, 'Noviembre']);

      const vuelta = await usuarioB.pedir('PATCH', `/carpetas/${idMes}/padre`, { padreId: idAnio });
      expect(vuelta.status).toBe(200);
      expect(await rutaDe(idMes)).toEqual(['2026', 'Noviembre']);
    });

    it('quien no es jefe no puede mover (403)', async () => {
      const r = await usuarioA.pedir('PATCH', `/carpetas/${idMes}/padre`, { padreId: idArchivo });
      expect(r.status).toBe(403);
    });

    it('no se mueve dentro de sí misma, de una subcarpeta, ni al mismo lugar (400)', async () => {
      expect((await usuarioB.pedir('PATCH', `/carpetas/${idAnio}/padre`, { padreId: idAnio })).status).toBe(400);
      expect((await usuarioB.pedir('PATCH', `/carpetas/${idAnio}/padre`, { padreId: idMes })).status).toBe(400);
      expect((await usuarioB.pedir('PATCH', `/carpetas/${idMes}/padre`, { padreId: idAnio })).status).toBe(400);
    });

    it('el jefe no puede mover a otro departamento (403)', async () => {
      const r = await usuarioB.pedir('PATCH', `/carpetas/${idArchivo}/padre`, {
        padreId: null,
        departamentoId: idGeneral,
      });
      expect(r.status).toBe(403);
    });

    it('ADMIN mueve una carpeta a otro departamento y la regresa', async () => {
      const ida = await admin.pedir('PATCH', `/carpetas/${idArchivo}/padre`, {
        padreId: null,
        departamentoId: idGeneral,
      });
      expect({ status: ida.status, cuerpo: ida.cuerpo }).toMatchObject({ status: 200 });

      // ya no está en el depto de prueba
      const raiz = await usuarioA.pedir('GET', `/carpetas/contenido?departamentoId=${idDepto}`);
      expect(raiz.cuerpo.carpetas.map((c: { id: string }) => c.id)).not.toContain(idArchivo);

      const vuelta = await admin.pedir('PATCH', `/carpetas/${idArchivo}/padre`, {
        padreId: null,
        departamentoId: idDepto,
      });
      expect(vuelta.status).toBe(200);

      // limpieza: el jefe la manda a la papelera
      expect((await usuarioB.pedir('DELETE', `/carpetas/${idArchivo}`)).status).toBe(200);
    });

    // ---------- Documentos (en la carpeta "Noviembre" del departamento de prueba) ----------

    let idDoc = '';
    // PDF mínimo, distinto en cada ejecución (si no, sería un duplicado)
    const pdf = Buffer.from(`%PDF-1.4\n% prueba e2e ${sufijo}\n%%EOF\n`);
    const numeroDoc = `E2E-${sufijo}`;

    it('un miembro sube un documento a una carpeta', async () => {
      const r = await usuarioA.subir(
        '/documentos',
        {
          departamentoId: idDepto,
          carpetaId: idMes,
          numeroDocumento: numeroDoc,
          rtn: '0801-1999-000123',
          nombre: 'Proveedor Ficticio E2E',
          fechaDocumento: '2026-11-02',
        },
        pdf,
        'documento de prueba.pdf',
      );
      expect({ status: r.status, cuerpo: r.cuerpo }).toMatchObject({ status: 201 });
      idDoc = r.cuerpo.id;
      expect(r.cuerpo.rtn).toBe('08011999000123'); // guardado sin guiones
      expect(r.cuerpo.nombre).toBe('Proveedor Ficticio E2E');
      expect(r.cuerpo.fechaDocumento).toBe('2026-11-02');
      expect(r.cuerpo.estadoLectura).toBe('PENDIENTE');
      expect(r.cuerpo.objectKey).toBeUndefined(); // datos internos nunca salen
    });

    it('rechaza el mismo archivo otra vez (409) y un archivo falso (400)', async () => {
      const repetido = await usuarioA.subir('/documentos', { departamentoId: idDepto }, pdf, 'otra vez.pdf');
      expect(repetido.status).toBe(409);
      const falso = await usuarioA.subir(
        '/documentos',
        { departamentoId: idDepto },
        Buffer.from('esto no es un PDF'),
        'falso.pdf',
      );
      expect(falso.status).toBe(400);
    });

    it('no se puede subir a un departamento ajeno (404)', async () => {
      const r = await usuarioA.subir('/documentos', { departamentoId: idGeneral }, pdf, 'x.pdf');
      expect(r.status).toBe(404);
    });

    it('aparece en su carpeta y se encuentra por número, RTN, proveedor y nombre de archivo', async () => {
      const lista = await usuarioA.pedir('GET', `/documentos?departamentoId=${idDepto}&carpetaId=${idMes}`);
      expect(lista.cuerpo.datos.map((d: { id: string }) => d.id)).toContain(idDoc);

      for (const q of [numeroDoc, '0801-1999-000123', 'proveedor ficticio', 'de prueba']) {
        const r = await usuarioA.pedir('GET', `/documentos/buscar?q=${encodeURIComponent(q)}`);
        expect(r.status).toBe(200);
        expect(r.cuerpo.datos.map((d: { id: string }) => d.id)).toContain(idDoc);
      }

      const excel = await usuarioA.pedir('GET', `/documentos/buscar?q=${numeroDoc}&formato=excel`);
      expect(excel.cuerpo.total).toBe(0);
    });

    it('"Otros documentos" no incluye facturas', async () => {
      const r = await admin.pedir('GET', '/documentos/buscar?excluirTipo=FAC&porPagina=100');
      expect(r.status).toBe(200);
      expect(r.cuerpo.datos.every((d: { tipoCodigo: string }) => d.tipoCodigo !== 'FAC')).toBe(true);
    });

    it('si el jefe quita el permiso de descarga: puede ver pero no descargar', async () => {
      expect((await usuarioA.pedir('GET', `/documentos/${idDoc}/descarga`)).status).toBe(200);

      await usuarioB.pedir('PATCH', `/departamentos/${idDepto}/miembros/${idA}`, { puedeDescargar: false });

      expect((await usuarioA.pedir('GET', `/documentos/${idDoc}/archivo`)).status).toBe(200);
      expect((await usuarioA.pedir('GET', `/documentos/${idDoc}/descarga`)).status).toBe(403);
    });

    it('solo el jefe lo manda a la papelera; solo ADMIN lo restaura', async () => {
      expect((await usuarioA.pedir('DELETE', `/documentos/${idDoc}`)).status).toBe(403);
      expect((await usuarioB.pedir('DELETE', `/documentos/${idDoc}`)).status).toBe(200);
      expect((await usuarioA.pedir('GET', `/documentos/${idDoc}`)).status).toBe(404);

      expect((await usuarioB.pedir('POST', `/documentos/${idDoc}/restaurar`)).status).toBe(403);
      expect((await admin.pedir('POST', `/documentos/${idDoc}/restaurar`)).status).toBe(201);
      expect((await usuarioA.pedir('GET', `/documentos/${idDoc}`)).status).toBe(200);
    });

    // ---------- Facturas Cliente (FAC): campos obligatorios también en el backend ----------

    const pdfFac = Buffer.from(`%PDF-1.4\n% factura cliente e2e ${sufijo}\n%%EOF\n`);
    const datosFac = {
      departamentoId: '', // se pone en la prueba (idDepto aún no existe aquí)
      tipo: 'FAC',
      numeroDocumento: `000-001-01-${String(sufijo).slice(-8)}`,
      fechaDocumento: '2026-11-05',
      codigoCliente: '0000000000999',
      nombre: 'Cliente Ficticio E2E',
      vendedor: 'Vendedor Ficticio',
      tipoVenta: 'contado',
    };

    // ---------- Submódulos: el ADMIN los da al departamento, el jefe a cada miembro ----------

    let idDocFac = '';

    it('sin submódulos asignados, el miembro no puede subir a Facturas Cliente (403)', async () => {
      const r = await usuarioA.subir('/documentos', { ...datosFac, departamentoId: idDepto }, pdfFac, 'factura e2e.pdf');
      expect(r.status).toBe(403);
    });

    it('solo ADMIN elige los submódulos del departamento (403 para el jefe)', async () => {
      expect((await usuarioB.pedir('PUT', `/departamentos/${idDepto}/tipos`, { tipoIds: [idFac] })).status).toBe(403);
      const r = await admin.pedir('PUT', `/departamentos/${idDepto}/tipos`, { tipoIds: [idFac] });
      expect(r.status).toBe(200);
      expect(r.cuerpo.map((t: { codigo: string }) => t.codigo)).toEqual(['FAC']);
    });

    it('el jefe solo reparte submódulos de su departamento (400 con uno que no tiene)', async () => {
      const r = await usuarioB.pedir('PATCH', `/departamentos/${idDepto}/miembros/${idA}`, { tipoIds: [idFpr] });
      expect(r.status).toBe(400);
    });

    it('el jefe le asigna un submódulo al miembro: aparece en "mios" y en su menú', async () => {
      const r = await usuarioB.pedir('PATCH', `/departamentos/${idDepto}/miembros/${idA}`, { tipoIds: [idFac] });
      expect(r.status).toBe(200);
      expect(r.cuerpo.tipoIds).toEqual([idFac]);

      const mios = await usuarioA.pedir('GET', '/departamentos/mios');
      expect(mios.cuerpo).toContainEqual(expect.objectContaining({ id: idDepto, tipoIds: [idFac] }));

      const arbol = await usuarioA.pedir('GET', '/tipos-documento/modulos');
      const codigos = [
        ...arbol.cuerpo.modulos.flatMap((m: { tipos: { codigo: string }[] }) => m.tipos),
        ...arbol.cuerpo.sueltos,
      ].map((t: { codigo: string }) => t.codigo);
      expect(codigos).toContain('FAC');
      expect(codigos).toContain('OTR'); // "Otro" siempre
      expect(codigos).not.toContain('FPR');
    });

    it('una Factura Cliente sin vendedor se rechaza (400) aunque el navegador se salte la validación', async () => {
      const { vendedor: _sinVendedor, ...incompleta } = { ...datosFac, departamentoId: idDepto };
      const r = await usuarioA.subir('/documentos', incompleta, pdfFac, 'factura e2e.pdf');
      expect(r.status).toBe(400);
      expect(r.cuerpo.message).toContain('vendedor');
    });

    it('una Factura Cliente completa se guarda con sus datos', async () => {
      const r = await usuarioA.subir('/documentos', { ...datosFac, departamentoId: idDepto }, pdfFac, 'factura e2e.pdf');
      expect({ status: r.status, cuerpo: r.cuerpo }).toMatchObject({ status: 201 });
      expect(r.cuerpo.tipoCodigo).toBe('FAC');
      expect(r.cuerpo.codigoCliente).toBe('0000000000999');
      expect(r.cuerpo.tipoVenta).toBe('CONTADO'); // se guarda en mayúsculas
      idDocFac = r.cuerpo.id;
    });

    it('cambiar un documento a Factura Cliente sin sus datos se rechaza (400)', async () => {
      // idDoc no tiene código de cliente, vendedor ni tipo de venta
      const r = await usuarioA.pedir('PATCH', `/documentos/${idDoc}`, { tipo: 'FAC' });
      expect(r.status).toBe(400);
    });

    it('si el jefe le quita el submódulo, ya no ve esos documentos (404) ni los encuentra', async () => {
      const r = await usuarioB.pedir('PATCH', `/departamentos/${idDepto}/miembros/${idA}`, { tipoIds: [] });
      expect(r.status).toBe(200);

      expect((await usuarioA.pedir('GET', `/documentos/${idDocFac}`)).status).toBe(404);
      const busqueda = await usuarioA.pedir('GET', `/documentos/buscar?tipo=FAC&departamentoId=${idDepto}`);
      expect(busqueda.cuerpo.total).toBe(0);

      expect((await usuarioA.pedir('GET', `/documentos/${idDoc}`)).status).toBe(200); // "Otro" lo sigue viendo
      expect((await usuarioB.pedir('GET', `/documentos/${idDocFac}`)).status).toBe(200); // el jefe ve todo su depto
    });

    // ---------- Mover a carpeta ----------

    it('mueve un documento a la raíz y de vuelta a su carpeta', async () => {
      const raiz = await usuarioA.pedir('PATCH', `/documentos/${idDoc}/carpeta`, { carpetaId: null });
      expect(raiz.status).toBe(200);
      const lista = await usuarioA.pedir('GET', `/documentos?departamentoId=${idDepto}`);
      expect(lista.cuerpo.datos.map((d: { id: string }) => d.id)).toContain(idDoc);

      const deVuelta = await usuarioA.pedir('PATCH', `/documentos/${idDoc}/carpeta`, { carpetaId: idMes });
      expect(deVuelta.status).toBe(200);
    });

    it('mover sin decir a dónde (cuerpo vacío) no lo manda a la raíz por accidente (400)', async () => {
      expect((await usuarioA.pedir('PATCH', `/documentos/${idDoc}/carpeta`, {})).status).toBe(400);
    });

    it('no se puede mover a una carpeta que no existe o es de otro departamento (404)', async () => {
      const r = await usuarioA.pedir('PATCH', `/documentos/${idDoc}/carpeta`, {
        carpetaId: '00000000-0000-4000-8000-000000000000',
      });
      expect(r.status).toBe(404);
    });

    // ---------- Aprobación del jefe (B es jefe del departamento, A es miembro) ----------

    let idSolicitud = '';
    const ids = (lista: { id: string }[]) => lista.map((x) => x.id);

    it('lo que sube un miembro queda PENDIENTE: lo ven él y su jefe, y aparece en la bandeja', async () => {
      const r = await usuarioA.pedir('GET', `/documentos/${idDoc}`);
      expect(r.cuerpo.estadoAprobacion).toBe('PENDIENTE');
      expect((await usuarioB.pedir('GET', `/documentos/${idDoc}`)).status).toBe(200);

      const bandeja = await usuarioB.pedir('GET', `/aprobaciones/pendientes?departamentoId=${idDepto}`);
      expect(bandeja.status).toBe(200);
      expect(ids(bandeja.cuerpo.documentos)).toContain(idDoc);

      const mias = await usuarioA.pedir('GET', '/aprobaciones/mias');
      expect(ids(mias.cuerpo.documentos)).toContain(idDoc);
    });

    it('un miembro no revisa (403) y el rechazo exige motivo (400)', async () => {
      expect((await usuarioA.pedir('PATCH', `/aprobaciones/documentos/${idDoc}/aprobar`)).status).toBe(403);
      expect((await usuarioA.pedir('GET', `/aprobaciones/pendientes?departamentoId=${idDepto}`)).status).toBe(403);
      expect((await usuarioB.pedir('PATCH', `/aprobaciones/documentos/${idDoc}/rechazar`, {})).status).toBe(400);
      expect(
        (await usuarioB.pedir('PATCH', `/aprobaciones/documentos/${idDoc}/rechazar`, { motivo: '    ' })).status,
      ).toBe(400);
    });

    it('el jefe lo rechaza con motivo; quien lo subió lo corrige y lo reenvía', async () => {
      const motivo = 'La fecha del documento no coincide';
      const rechazo = await usuarioB.pedir('PATCH', `/aprobaciones/documentos/${idDoc}/rechazar`, { motivo });
      expect(rechazo.status).toBe(200);

      const visto = await usuarioA.pedir('GET', `/documentos/${idDoc}`);
      expect(visto.cuerpo).toMatchObject({ estadoAprobacion: 'RECHAZADO', motivoRechazo: motivo });
      // ya fue revisado: no se revisa dos veces (409)
      expect((await usuarioB.pedir('PATCH', `/aprobaciones/documentos/${idDoc}/aprobar`)).status).toBe(409);

      // lo suyo, sin aprobar, lo corrige directo
      expect((await usuarioA.pedir('PATCH', `/documentos/${idDoc}`, { fechaDocumento: '2026-11-03' })).status).toBe(200);
      expect((await usuarioA.pedir('POST', `/aprobaciones/documentos/${idDoc}/reenviar`)).status).toBe(200);
      expect((await usuarioA.pedir('GET', `/documentos/${idDoc}`)).cuerpo.estadoAprobacion).toBe('PENDIENTE');
    });

    it('el jefe lo aprueba', async () => {
      expect((await usuarioB.pedir('PATCH', `/aprobaciones/documentos/${idDoc}/aprobar`)).status).toBe(200);
      expect((await usuarioA.pedir('GET', `/documentos/${idDoc}`)).cuerpo.estadoAprobacion).toBe('APROBADO');
    });

    it('lo que sube el jefe entra aprobado', async () => {
      const pdfJefe = Buffer.from(`%PDF-1.4\n% jefe e2e ${sufijo}\n%%EOF\n`);
      const r = await usuarioB.subir('/documentos', { departamentoId: idDepto }, pdfJefe, 'del jefe.pdf');
      expect({ status: r.status, cuerpo: r.cuerpo }).toMatchObject({ status: 201 });
      expect(r.cuerpo.estadoAprobacion).toBe('APROBADO');
    });

    it('ya aprobado, el miembro no edita sin permiso del jefe (403)', async () => {
      const r = await usuarioA.pedir('PATCH', `/documentos/${idDoc}`, { numeroDocumento: `${numeroDoc}-X` });
      expect(r.status).toBe(403);
      const e = await usuarioA.pedir('GET', `/aprobaciones/documentos/${idDoc}/edicion`);
      expect(e.cuerpo).toMatchObject({ edicionDirecta: false, solicitud: null });
    });

    it('pide permiso con justificación (obligatoria) y no lo repite mientras esté abierto', async () => {
      const corta = await usuarioA.pedir('POST', '/aprobaciones/solicitudes', { documentoId: idDoc, justificacion: 'corto' });
      expect(corta.status).toBe(400);

      const s = await usuarioA.pedir('POST', '/aprobaciones/solicitudes', {
        documentoId: idDoc,
        justificacion: 'El número del documento se leyó mal en el escaneo',
      });
      expect({ status: s.status, cuerpo: s.cuerpo }).toMatchObject({ status: 201 });
      idSolicitud = s.cuerpo.id;

      const otra = await usuarioA.pedir('POST', '/aprobaciones/solicitudes', {
        documentoId: idDoc,
        justificacion: 'Otra solicitud para el mismo documento',
      });
      expect(otra.status).toBe(409);
      // todavía pendiente: sigue sin poder editar
      expect((await usuarioA.pedir('PATCH', `/documentos/${idDoc}`, { numeroDocumento: `${numeroDoc}-X` })).status).toBe(403);
    });

    it('el jefe aprueba la solicitud y el miembro edita UNA sola vez', async () => {
      const bandeja = await usuarioB.pedir('GET', '/aprobaciones/pendientes');
      expect(ids(bandeja.cuerpo.solicitudes)).toContain(idSolicitud);
      expect((await usuarioA.pedir('PATCH', `/aprobaciones/solicitudes/${idSolicitud}/aprobar`)).status).toBe(403);
      expect((await usuarioB.pedir('PATCH', `/aprobaciones/solicitudes/${idSolicitud}/aprobar`)).status).toBe(200);

      const editar = await usuarioA.pedir('PATCH', `/documentos/${idDoc}`, { numeroDocumento: `${numeroDoc}-X` });
      expect(editar.status).toBe(200);
      expect(editar.cuerpo.numeroDocumento).toBe(`${numeroDoc}-X`);

      // el permiso ya se usó
      expect((await usuarioA.pedir('PATCH', `/documentos/${idDoc}`, { numeroDocumento: numeroDoc })).status).toBe(403);
      const e = await usuarioA.pedir('GET', `/aprobaciones/documentos/${idDoc}/edicion`);
      expect(e.cuerpo.solicitud.estado).toBe('USADA');
    });

    it('el jefe rechaza una solicitud con motivo, y él edita directo pero con justificación', async () => {
      const s = await usuarioA.pedir('POST', '/aprobaciones/solicitudes', {
        documentoId: idDoc,
        justificacion: 'Quiero regresar el número que tenía antes',
      });
      expect(s.status).toBe(201);
      expect((await usuarioB.pedir('PATCH', `/aprobaciones/solicitudes/${s.cuerpo.id}/rechazar`, {})).status).toBe(400);
      const motivo = 'El número nuevo es el correcto';
      expect(
        (await usuarioB.pedir('PATCH', `/aprobaciones/solicitudes/${s.cuerpo.id}/rechazar`, { motivo })).status,
      ).toBe(200);
      const e = await usuarioA.pedir('GET', `/aprobaciones/documentos/${idDoc}/edicion`);
      expect(e.cuerpo.solicitud).toMatchObject({ estado: 'RECHAZADA', motivoRechazo: motivo });

      // el jefe no pide permiso, pero sin justificación no edita (400)
      expect((await usuarioB.pedir('PATCH', `/documentos/${idDoc}`, { numeroDocumento: numeroDoc })).status).toBe(400);
      const conJustificacion = await usuarioB.pedir('PATCH', `/documentos/${idDoc}`, {
        numeroDocumento: numeroDoc,
        justificacion: 'Se regresa al número que trae la factura',
      });
      expect(conJustificacion.status).toBe(200);
    });

    // ---------- Permiso "puede aprobar" (como subir o crear carpetas) ----------

    it('el jefe le da a un miembro el permiso de aprobar: revisa como el jefe', async () => {
      expect((await usuarioA.pedir('GET', '/aprobaciones/pendientes')).cuerpo).toEqual({ documentos: [], solicitudes: [] });

      const r = await usuarioB.pedir('PATCH', `/departamentos/${idDepto}/miembros/${idA}`, { puedeAprobar: true });
      expect(r.status).toBe(200);
      expect(r.cuerpo.puedeAprobar).toBe(true);
      const mios = await usuarioA.pedir('GET', '/departamentos/mios');
      expect(mios.cuerpo).toContainEqual(expect.objectContaining({ id: idDepto, puedeAprobar: true }));

      // lo que sube entra aprobado, y ya puede abrir la bandeja de su departamento
      const pdfAprobador = Buffer.from(`%PDF-1.4\n% aprobador e2e ${sufijo}\n%%EOF\n`);
      const subido = await usuarioA.subir('/documentos', { departamentoId: idDepto }, pdfAprobador, 'del aprobador.pdf');
      expect({ status: subido.status, cuerpo: subido.cuerpo }).toMatchObject({ status: 201 });
      expect(subido.cuerpo.estadoAprobacion).toBe('APROBADO');
      expect((await usuarioA.pedir('GET', `/aprobaciones/pendientes?departamentoId=${idDepto}`)).status).toBe(200);

      // edita directo, pero con justificación (igual que el jefe)
      expect((await usuarioA.pedir('PATCH', `/documentos/${idDoc}`, { numeroDocumento: `${numeroDoc}-Y` })).status).toBe(400);
      const editar = await usuarioA.pedir('PATCH', `/documentos/${idDoc}`, {
        numeroDocumento: numeroDoc,
        justificacion: 'Prueba del permiso de aprobar',
      });
      expect(editar.status).toBe(200);
    });

    it('quien aprueba sin ser jefe solo tiene en la bandeja lo de sus submódulos', async () => {
      const bandeja = async (quien: Cliente) => {
        const r = await quien.pedir('GET', `/aprobaciones/pendientes?departamentoId=${idDepto}`);
        return (r.cuerpo.documentos as { id: string }[]).map((d) => d.id);
      };
      expect(await bandeja(usuarioB)).toContain(idDocFac); // el jefe ve todo su departamento
      expect(await bandeja(usuarioA)).not.toContain(idDocFac); // A no tiene Facturas Cliente

      await usuarioB.pedir('PATCH', `/departamentos/${idDepto}/miembros/${idA}`, { tipoIds: [idFac] });
      expect(await bandeja(usuarioA)).toContain(idDocFac);
      await usuarioB.pedir('PATCH', `/departamentos/${idDepto}/miembros/${idA}`, { tipoIds: [] });
    });

    it('al quitarle el permiso, vuelve a ser un miembro normal (403 en la bandeja)', async () => {
      const r = await usuarioB.pedir('PATCH', `/departamentos/${idDepto}/miembros/${idA}`, { puedeAprobar: false });
      expect(r.status).toBe(200);
      expect((await usuarioA.pedir('GET', `/aprobaciones/pendientes?departamentoId=${idDepto}`)).status).toBe(403);
    });

    // ---------- Módulos ----------

    it('cualquier usuario ve los módulos, pero solo ADMIN los crea (403)', async () => {
      const r = await usuarioA.pedir('GET', '/tipos-documento/modulos');
      expect(r.status).toBe(200);
      expect(Array.isArray(r.cuerpo.modulos)).toBe(true);
      expect((await usuarioA.pedir('POST', '/tipos-documento/modulos', { nombre: 'No debe crearse' })).status).toBe(403);
    });
  });

    describe('mi contraseña', () => {
    const usuarioC = new Cliente();
    const otraSesionC = new Cliente(); // como si tuviera el sistema abierto en otro navegador
    const correoC = `e2e-c-${sufijo}@prueba.local`;
    const claveC = claveAleatoria();
    const claveNueva = claveAleatoria();
    let idC = '';

    beforeAll(async () => {
      const c = await admin.pedir('POST', '/usuarios', {
        correo: correoC,
        nombre: 'E2E Usuario C',
        rol: 'USUARIO',
        contrasena: claveC,
      });
      expect({ status: c.status, cuerpo: c.cuerpo }).toMatchObject({ status: 201 });
      idC = c.cuerpo.id;
      await usuarioC.login(correoC, claveC);
      await otraSesionC.login(correoC, claveC);
    });

    afterAll(async () => {
      if (idC) await admin.pedir('PATCH', `/usuarios/${idC}`, { activo: false });
    });

    it('con la contraseña actual equivocada da 400 (no 401) y no lo saca del sistema', async () => {
      const r = await usuarioC.pedir('POST', '/auth/contrasena', { actual: 'no-es-la-actual-123', nueva: claveNueva });
      expect(r.status).toBe(400);
      expect((await usuarioC.pedir('GET', '/auth/yo')).status).toBe(200);
    });

    it('la cambia: sigue dentro, sus otras sesiones se cierran y solo sirve la nueva', async () => {
      const r = await usuarioC.pedir('POST', '/auth/contrasena', { actual: claveC, nueva: claveNueva });
      expect(r.status).toBe(204);

      expect((await usuarioC.pedir('GET', '/auth/yo')).status).toBe(200); // esta sesión sigue
      expect((await otraSesionC.pedir('GET', '/auth/yo')).status).toBe(401); // la otra se cerró
      // No se prueba el login con la vieja/nueva aquí: el límite de intentos de login (429)
      // ya se alcanza con los demás logins de esta corrida. Se verifica a mano en el navegador.
    });
  });

  describe('rol ADMIN', () => {
    it('Datos históricos: solo ADMIN; se sube y se crean carpetas, nada más', async () => {
      const mios = await admin.pedir('GET', '/departamentos/mios');
      const h = mios.cuerpo.find((d: { esHistorico: boolean }) => d.esHistorico);
      expect(h).toBeDefined();
      expect(h.esJefe).toBe(false); // sin Equipo ni acciones de jefe

      // no se le agregan personas
      const r = await admin.pedir('POST', `/departamentos/${h.id}/miembros`, { usuarioId: idB });
      expect(r.status).toBe(400);
      // un usuario normal no lo ve
      const deB = await usuarioB.pedir('GET', '/departamentos/mios');
      expect(deB.cuerpo.some((d: { esHistorico: boolean }) => d.esHistorico)).toBe(false);

      // crear carpeta: sí. Renombrarla o borrarla: no
      const c = await admin.pedir('POST', '/carpetas', { departamentoId: h.id, nombre: `prueba-${Date.now()}` });
      expect(c.status).toBe(201);
      expect((await admin.pedir('PATCH', `/carpetas/${c.cuerpo.id}`, { nombre: 'otro nombre' })).status).toBe(403);
      expect((await admin.pedir('DELETE', `/carpetas/${c.cuerpo.id}`)).status).toBe(403);
    });
    
    it('carga masiva: sube varios, salta repetidos, avisa los que no sirven y no acepta Facturas Cliente', async () => {
      const d = await admin.pedir('POST', '/departamentos', { nombre: `E2E Masiva ${sufijo}` });
      expect(d.status).toBe(201);
      const uno = Buffer.from(`%PDF-1.4\n% masiva 1 ${sufijo}\n%%EOF\n`);
      const dos = Buffer.from(`%PDF-1.4\n% masiva 2 ${sufijo}\n%%EOF\n`);

      const r = await admin.subirVarios('/documentos/lote', { departamentoId: d.cuerpo.id }, [
        { contenido: uno, nombre: 'masiva 1.pdf' },
        { contenido: uno, nombre: 'masiva 1 otra vez.pdf' }, // el mismo archivo
        { contenido: Buffer.from('esto no es un PDF'), nombre: 'falso.pdf' },
        { contenido: dos, nombre: 'masiva 2.pdf' },
      ]);
      expect({ status: r.status, cuerpo: r.cuerpo }).toMatchObject({ status: 201 });
      expect((r.cuerpo as { estado: string }[]).map((x) => x.estado)).toEqual(['SUBIDO', 'REPETIDO', 'ERROR', 'SUBIDO']);
      expect(r.cuerpo[0].documentoId).toBeTruthy();
      expect(JSON.stringify(r.cuerpo)).not.toContain('objectKey'); // datos internos nunca salen

      // Facturas Cliente necesitan sus datos: no van en carga masiva
      const fac = await admin.subirVarios('/documentos/lote', { departamentoId: d.cuerpo.id, tipo: 'FAC' }, [
        { contenido: Buffer.from(`%PDF-1.4\n% masiva 3 ${sufijo}\n%%EOF\n`), nombre: 'factura.pdf' },
      ]);
      expect(fac.status).toBe(400);
    });

    it('desde/hasta filtran por la fecha del documento (2021 en adelante) y, si no tiene, por la de subida', async () => {
      const d = await admin.pedir('POST', '/departamentos', { nombre: `Fechas E2E ${sufijo}` });
      const departamentoId = d.cuerpo.id as string;
      const subir = async (nombre: string, campos = {}) =>
        expect((await admin.subir('/documentos', { departamentoId, ...campos }, Buffer.from(`%PDF-1.4 ${nombre} ${sufijo}`), nombre)).status).toBe(201);
      await subir('viejo.pdf', { fechaDocumento: '2021-12-31' });
      await subir('sin-fecha.pdf');
      const buscar = async (filtro: string) => {
        const r = await admin.pedir('GET', `/documentos/buscar?departamentoId=${departamentoId}&${filtro}`);
        return r.status === 200 ? r.cuerpo.datos.map((x: { nombreOriginal: string }) => x.nombreOriginal) : r.status;
      };

      expect(await buscar('desde=2021-01-01&hasta=2021-12-31')).toEqual(['viejo.pdf']);
      expect(await buscar('desde=2022-01-01')).toEqual(['sin-fecha.pdf']);
      expect(await buscar('desde=2021-12-31')).toHaveLength(2);
      expect(await buscar('hasta=2021-12-30')).toEqual([]);
      expect(await buscar('desde=2020-12-31')).toBe(400);
    });

    it('crear y cambiar módulos y submódulos queda en la auditoría, con la IP', async () => {
      const m = await admin.pedir('POST', '/tipos-documento/modulos', { nombre: `Módulo E2E ${sufijo}` });
      expect(m.status).toBe(201);
      const codigo = 'AU' + String(sufijo).slice(-6).replace(/\d/g, (d) => 'ABCDEFGHIJ'[Number(d)]!);
      const t = await admin.pedir('POST', '/tipos-documento', { codigo, nombre: `Submódulo E2E ${sufijo}` });
      expect(t.status).toBe(201);
      await admin.pedir('PUT', `/tipos-documento/${t.cuerpo.id}/configuracion`, { campos: [], pistas: ['prueba'] });
      await admin.pedir('PATCH', `/tipos-documento/${t.cuerpo.id}`, { activo: false });
      await admin.pedir('PATCH', `/tipos-documento/modulos/${m.cuerpo.id}`, { activo: false });

      const registros = async (entidad: string, id: number) => {
        const r = await admin.pedir('GET', `/auditoria?entidad=${entidad}&porPagina=100`);
        const datos = r.cuerpo.datos.filter((x: { entidadId: string }) => x.entidadId === String(id));
        for (const x of datos) expect(x).toMatchObject({ usuario: ADMIN_CORREO, ip: expect.any(String) });
        return datos.map((x: { accion: string; detalle: { cambios?: object } }) => [x.accion, Object.keys(x.detalle.cambios ?? {}).sort()]);
      };
      expect(await registros('modulo', m.cuerpo.id)).toEqual([['MODULO_ACTUALIZADO', ['activo']], ['MODULO_CREADO', []]]);
      expect(await registros('submodulo', t.cuerpo.id)).toEqual([
        ['SUBMODULO_ACTUALIZADO', ['activo']],
        ['SUBMODULO_ACTUALIZADO', ['campos', 'pistas']],
        ['SUBMODULO_CREADO', []],
      ]);
    });

    it('una fecha que no existe responde 400, no 500', async () => {
      expect((await admin.pedir('PATCH', `/documentos/${randomUUID()}`, { fechaDocumento: '2026-02-31' })).status).toBe(400);
      expect((await admin.pedir('GET', '/documentos/buscar?desde=2026-02-31')).status).toBe(400);
      expect((await admin.pedir('GET', '/auditoria?hasta=2026-10-01T10:00:00Z')).status).toBe(400);
    });

    it('el mismo archivo no queda dos veces: ni subiéndolo a la vez, ni restaurándolo de la papelera (409)', async () => {
      const d = await admin.pedir('POST', '/departamentos', { nombre: `Repetidos E2E ${sufijo}` });
      const departamentoId = d.cuerpo.id as string;
      const c = await admin.pedir('POST', '/carpetas', { departamentoId, nombre: 'Uno' });
      const archivo = Buffer.from(`%PDF-1.4 repetido ${sufijo}`);
      const subir = (campos = {}) => admin.subir('/documentos', { departamentoId, ...campos }, archivo, 'r.pdf');

      const juntos = await Promise.all([1, 2, 3, 4, 5].map(() => subir()));
      expect(juntos.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409]);

      // a la papelera, se vuelve a subir (en una carpeta) y ya no se puede restaurar el primero
      const id = juntos.find((r) => r.status === 201)!.cuerpo.id as string;
      await admin.pedir('DELETE', `/documentos/${id}`);
      expect((await subir({ carpetaId: c.cuerpo.id })).status).toBe(201);
      expect((await admin.pedir('POST', `/documentos/${id}/restaurar`)).status).toBe(409);

      // lo mismo con la carpeta completa: no se restaura si su archivo ya está otra vez
      await admin.pedir('DELETE', `/carpetas/${c.cuerpo.id}`);
      expect((await subir()).status).toBe(201);
      const r = await admin.pedir('POST', `/carpetas/${c.cuerpo.id}/restaurar`);
      expect(r.status).toBe(409);
      expect(r.cuerpo.message).toContain('Un archivo de esta carpeta');
    });

    it('campos por submódulo: el ADMIN los define, se validan al subir, se buscan y se editan', async () => {
      // submódulo nuevo (código solo con letras)
      const codigo = 'CT' + String(sufijo).slice(-6).replace(/\d/g, (d) => 'ABCDEFGHIJ'[Number(d)]!);
      const t = await admin.pedir('POST', '/tipos-documento', { codigo, nombre: `Contratos E2E ${sufijo}` });
      expect({ status: t.status, cuerpo: t.cuerpo }).toMatchObject({ status: 201 });
      const ruta = `/tipos-documento/${t.cuerpo.id}/configuracion`;

      const conf = await admin.pedir('PUT', ruta, {
        campos: [
          { clave: 'numero_contrato', etiqueta: 'No. de contrato', tipo: 'texto', obligatorio: true, comoAparece: ['Contrato No.'] },
          { clave: 'fecha_firma', etiqueta: 'Fecha de firma', tipo: 'fecha', obligatorio: false, comoAparece: [] },
        ],
        pistas: ['contrato de', 'las partes'],
      });
      expect({ status: conf.status, cuerpo: conf.cuerpo }).toMatchObject({ status: 200 });
      expect(conf.cuerpo.campos[1].comoAparece).toEqual(['Fecha de firma']); // sin "cómo aparece": su nombre
      // solo el ADMIN configura
      expect((await usuarioA.pedir('PUT', ruta, { campos: [], pistas: [] })).status).toBe(403);

      const d = await admin.pedir('POST', '/departamentos', { nombre: `E2E Campos ${sufijo}` });
      const base = { departamentoId: d.cuerpo.id, tipo: codigo };
      const pdfC = Buffer.from(`%PDF-1.4\n% contrato ${sufijo}\n%%EOF\n`);
      const subir = (datos?: object) =>
        admin.subir('/documentos', datos ? { ...base, datos: JSON.stringify(datos) } : base, pdfC, 'contrato.pdf');

      expect((await subir()).status).toBe(400); // falta el obligatorio
      expect((await subir({ numero_contrato: 'C-1', inventado: 'x' })).status).toBe(400); // campo que no existe
      expect((await subir({ numero_contrato: 'C-1', fecha_firma: '31/02/2026' })).status).toBe(400); // fecha imposible

      const numero = `C-${sufijo}`;
      const ok = await subir({ numero_contrato: numero, fecha_firma: '15/03/2026' });
      expect({ status: ok.status, cuerpo: ok.cuerpo }).toMatchObject({ status: 201 });
      expect(ok.cuerpo.datos).toEqual({ numero_contrato: numero, fecha_firma: '2026-03-15' });

      // el buscador también busca en los campos propios
      const b = await admin.pedir('GET', `/documentos/buscar?q=${encodeURIComponent(numero)}`);
      expect((b.cuerpo.datos as { id: string }[]).some((x) => x.id === ok.cuerpo.id)).toBe(true);

      // editar un campo: el otro se conserva
      const e = await admin.pedir('PATCH', `/documentos/${ok.cuerpo.id}`, {
        datos: { fecha_firma: '2026-04-01' },
        justificacion: 'Corrección de la fecha de firma',
      });
      expect({ status: e.status, cuerpo: e.cuerpo }).toMatchObject({ status: 200 });
      expect(e.cuerpo.datos).toEqual({ numero_contrato: numero, fecha_firma: '2026-04-01' });

      // se desactiva para no llenar el menú con submódulos de prueba
      await admin.pedir('PATCH', `/tipos-documento/${t.cuerpo.id}`, { activo: false });
    });

    it('lectura: el ADMIN cambia las etiquetas generales; un usuario no puede', async () => {
      const antes = await admin.pedir('GET', '/lectura/etiquetas');
      expect({ status: antes.status, cuerpo: antes.cuerpo }).toMatchObject({ status: 200 });
      expect((await usuarioA.pedir('GET', '/lectura/etiquetas')).status).toBe(403);
      expect((await usuarioA.pedir('PUT', '/lectura/etiquetas', antes.cuerpo)).status).toBe(403);

      const nuevas = { ...antes.cuerpo, nombre: [...antes.cuerpo.nombre, ` Prueba E2E ${sufijo} `] };
      const r = await admin.pedir('PUT', '/lectura/etiquetas', nuevas);
      expect({ status: r.status, cuerpo: r.cuerpo }).toMatchObject({ status: 200 });
      expect(r.cuerpo.nombre).toContain(`Prueba E2E ${sufijo}`); // sin espacios de más

      // datos inválidos: 400
      expect((await admin.pedir('PUT', '/lectura/etiquetas', { ...nuevas, fecha: ['x'] })).status).toBe(400);

      // se deja como estaba
      await admin.pedir('PUT', '/lectura/etiquetas', antes.cuerpo);
    });

    it('por clasificar: un documento "Otro" se clasifica una sola vez (o se descarta la sugerencia)', async () => {
      const d = await admin.pedir('POST', '/departamentos', { nombre: `E2E Clasificar ${sufijo}` });
      const pdfO = Buffer.from(`%PDF-1.4\n% otro ${sufijo}\n%%EOF\n`);
      const subido = await admin.subir('/documentos', { departamentoId: d.cuerpo.id }, pdfO, 'otro.pdf');
      expect({ status: subido.status, cuerpo: subido.cuerpo }).toMatchObject({ status: 201 });
      const ruta = `/documentos/${subido.cuerpo.id}/clasificacion`;

      expect((await admin.pedir('GET', '/documentos/por-clasificar')).status).toBe(200);
      expect((await admin.pedir('PATCH', ruta, {})).status).toBe(400); // hay que decir qué hacer
      expect((await admin.pedir('PATCH', ruta, { tipo: 'OTR' })).status).toBe(400);
      expect((await admin.pedir('PATCH', ruta, { tipo: null })).status).toBe(200); // descartar: sigue "Otro"

      const r = await admin.pedir('PATCH', ruta, { tipo: 'FPR' });
      expect({ status: r.status, cuerpo: r.cuerpo }).toMatchObject({ status: 200 });
      expect(r.cuerpo.tipoCodigo).toBe('FPR');
      expect((await admin.pedir('PATCH', ruta, { tipo: 'FPR' })).status).toBe(409); // ya tiene su tipo
      // un usuario que no es del departamento no lo ve
      expect((await usuarioA.pedir('PATCH', ruta, { tipo: 'FPR' })).status).toBe(404);
    });

    it('escáneres: el ADMIN dice qué impresora manda a qué departamento; un usuario no puede', async () => {
      const d = await admin.pedir('POST', '/departamentos', { nombre: `E2E Escaner ${sufijo}` });
      const sub = `xerox-e2e-${sufijo}`.toLowerCase().slice(0, 60);

      expect((await usuarioA.pedir('GET', '/escaneos/fuentes')).status).toBe(403);
      // la subcarpeta no puede salirse de la carpeta de escaneos
      const mala = await admin.pedir('POST', '/escaneos/fuentes', { nombre: 'Mala', subcarpeta: '../windows', departamentoId: d.cuerpo.id });
      expect(mala.status).toBe(400);

      const f = await admin.pedir('POST', '/escaneos/fuentes', { nombre: `Xerox E2E ${sufijo}`, subcarpeta: sub, departamentoId: d.cuerpo.id });
      expect({ status: f.status, cuerpo: f.cuerpo }).toMatchObject({ status: 201 });
      // misma subcarpeta dos veces: 409
      expect((await admin.pedir('POST', '/escaneos/fuentes', { nombre: 'Otra', subcarpeta: sub, departamentoId: d.cuerpo.id })).status).toBe(409);

      const lista = await admin.pedir('GET', '/escaneos/fuentes');
      expect((lista.cuerpo as { subcarpeta: string }[]).some((x) => x.subcarpeta === sub)).toBe(true);

      // se desactiva (no se borra)
      const off = await admin.pedir('PATCH', `/escaneos/fuentes/${f.cuerpo.id}`, { activo: false });
      expect({ status: off.status, activo: off.cuerpo?.activo }).toEqual({ status: 200, activo: false });
    });

    it('un nombre repetido da 409 (departamento, módulo, impresora) y los espacios de los lados se quitan', async () => {
      const nombre = `Repetido E2E ${sufijo}`;
      const d = await admin.pedir('POST', '/departamentos', { nombre: `  ${nombre}  ` });
      expect({ status: d.status, nombre: d.cuerpo.nombre }).toEqual({ status: 201, nombre });
      expect((await admin.pedir('POST', '/departamentos', { nombre })).status).toBe(409);

      const m = await admin.pedir('POST', '/tipos-documento/modulos', { nombre });
      expect(m.status).toBe(201);
      expect((await admin.pedir('POST', '/tipos-documento/modulos', { nombre })).status).toBe(409);

      const impresora = { nombre, subcarpeta: `repetida-${sufijo}`, departamentoId: d.cuerpo.id };
      const f = await admin.pedir('POST', '/escaneos/fuentes', impresora);
      expect(f.status).toBe(201);
      expect((await admin.pedir('POST', '/escaneos/fuentes', impresora)).status).toBe(409);

      const u = await admin.pedir('PATCH', `/usuarios/${idA}`, { nombre: '  E2E Usuario A  ' });
      expect({ status: u.status, nombre: u.cuerpo.nombre }).toEqual({ status: 200, nombre: 'E2E Usuario A' });

      // no se borra nada: lo de prueba queda inactivo
      await admin.pedir('PATCH', `/escaneos/fuentes/${f.cuerpo.id}`, { activo: false });
      await admin.pedir('PATCH', `/tipos-documento/modulos/${m.cuerpo.id}`, { activo: false });
      await admin.pedir('PATCH', `/departamentos/${d.cuerpo.id}`, { activo: false });
    });

    it('no puede quitarse su propio rol de administrador (400)', async () => {
      const yo = await admin.pedir('GET', '/auth/yo');
      const r = await admin.pedir('PATCH', `/usuarios/${yo.cuerpo.id}`, {
        rol: 'USUARIO',
      });
      expect(r.status).toBe(400);
    });

    it('la contraseña necesita al menos 4 caracteres, una letra y un número (400)', async () => {
      for (const contrasena of ['abcd', '12345678', 'a1']) {
        const r = await admin.pedir('POST', '/usuarios', {
          correo: `e2e-clave-${sufijo}@prueba.local`,
          nombre: 'E2E Clave Inválida',
          rol: 'USUARIO',
          contrasena,
        });
        expect({ contrasena, status: r.status }).toEqual({ contrasena, status: 400 });
      }
    });

    it('rechaza campos que no existen en el DTO (400)', async () => {
      const r = await admin.pedir('PATCH', `/usuarios/${idA}`, {
        correo: 'otro@prueba.local',
      });
      expect(r.status).toBe(400);
    });

    it('al cambiar el rol de un usuario, su sesión se cierra', async () => {
      expect((await usuarioA.pedir('GET', '/auth/yo')).status).toBe(200);

      // Solo hay dos roles: se cambia a ADMIN (al final se desactiva en afterAll)
      await admin.pedir('PATCH', `/usuarios/${idA}`, { rol: 'ADMIN' });

      expect((await usuarioA.pedir('GET', '/auth/yo')).status).toBe(401);
    });

    it('la auditoría registró inicios de sesión y cambios de departamento', async () => {
      const r = await admin.pedir('GET', '/auditoria?porPagina=100');
      expect(r.status).toBe(200);
      const acciones = (r.cuerpo as { datos: { accion: string }[] }).datos.map(
        (x) => x.accion,
      );
      expect(acciones).toContain('LOGIN_OK');
      expect(acciones).toContain('USUARIO_CREADO');
      expect(acciones).toContain('DEPARTAMENTO_CREADO');
      expect(acciones).toContain('MIEMBRO_AGREGADO');
      expect(acciones).toContain('CARPETA_CREADA');
      expect(acciones).toContain('CARPETA_RESTAURADA');
      expect(acciones).toContain('DOCUMENTO_SUBIDO');
      expect(acciones).toContain('CONTRASENA_CAMBIADA');
      expect(acciones).toContain('DOCUMENTO_DESCARGADO');
      expect(acciones).toContain('DOCUMENTO_MOVIDO');
      expect(acciones).toContain('CARPETA_MOVIDA');

      // aprobaciones: se buscan por acción (pueden quedar fuera de las últimas 100)
      for (const accion of [
        'DOCUMENTO_APROBADO',
        'DOCUMENTO_RECHAZADO',
        'DOCUMENTO_REENVIADO',
        'EDICION_SOLICITADA',
        'EDICION_APROBADA',
        'EDICION_RECHAZADA',
      ]) {
        const a = await admin.pedir('GET', `/auditoria?accion=${accion}&porPagina=1`);
        expect({ accion, total: a.cuerpo.total }).toMatchObject({ accion, total: expect.any(Number) });
        expect(a.cuerpo.total).toBeGreaterThan(0);
      }
    });
  });
});