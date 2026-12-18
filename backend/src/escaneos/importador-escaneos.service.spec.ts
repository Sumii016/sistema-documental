import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Logger } from '@nestjs/common';
import { ImportadorEscaneosService } from './importador-escaneos.service';

// Jest no carga los módulos ESM de Nest que usan estos archivos
jest.mock('@nestjs/typeorm', () => ({ InjectRepository: () => () => undefined }));
jest.mock('../documentos/documentos.service', () => ({ DocumentosService: class {} }));

describe('ImportadorEscaneosService', () => {
  let base: string;
  const fuentes = { findBy: jest.fn(), update: jest.fn() };
  const documentos = { importarEscaneo: jest.fn() };
  let servicio: ImportadorEscaneosService;

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    base = mkdtempSync(join(tmpdir(), 'escaneos-'));
    process.env.ESCANEOS_CARPETA = base;
    servicio = new ImportadorEscaneosService(
      fuentes as never,
      documentos as never,
      { registrar: jest.fn() } as never,
    );
    servicio.onApplicationBootstrap();
  });

  afterEach(() => {
    servicio.onModuleDestroy();
    delete process.env.ESCANEOS_CARPETA;
    rmSync(base, { recursive: true, force: true });
    jest.restoreAllMocks();
  });

  it('si falla la base de datos no lanza error (cerraría la API) y la próxima vuelta sí corre', async () => {
    fuentes.findBy.mockRejectedValueOnce(new Error('BD caída')).mockResolvedValueOnce([]);
    await expect(servicio.revisar()).resolves.toBeUndefined();
    await servicio.revisar();
    expect(fuentes.findBy).toHaveBeenCalledTimes(2);
  });

  it('un archivo con problema no detiene a los demás, y se queda en la carpeta', async () => {
    const carpeta = join(base, 'xerox');
    mkdirSync(carpeta);
    for (const nombre of ['a.pdf', 'b.pdf']) {
      writeFileSync(join(carpeta, nombre), 'x');
      utimesSync(join(carpeta, nombre), new Date(0), new Date(0));
    }
    fuentes.findBy.mockResolvedValueOnce([{ id: 1, nombre: 'Xerox', subcarpeta: 'xerox' }]);
    documentos.importarEscaneo.mockImplementation((_contenido: Buffer, nombre: string) =>
      nombre === 'a.pdf'
        ? Promise.reject(new Error('falla'))
        : Promise.resolve({ estado: 'SUBIDO', documento: { id: 'd1' } }),
    );

    await servicio.revisar();

    expect(existsSync(join(carpeta, 'a.pdf'))).toBe(true);
    expect(existsSync(join(carpeta, 'b.pdf'))).toBe(false);
  });
});
