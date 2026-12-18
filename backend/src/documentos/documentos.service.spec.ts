import { ConflictException } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { UQ_DOCUMENTO_ARCHIVO } from '../comun/errores-bd';
import { DocumentosService } from './documentos.service';

// Jest no carga los módulos ESM de Nest que usan estos archivos
jest.mock('@nestjs/typeorm', () => ({ InjectRepository: () => () => undefined }));
jest.mock('../storage/storage.service', () => ({ StorageService: class {} }));

const PDF = Buffer.from('%PDF-1.4 prueba');
const choque = (constraint: string) =>
  new QueryFailedError('INSERT', [], Object.assign(new Error('duplicado'), { code: '23505', constraint }));

describe('DocumentosService: el mismo archivo subido dos veces al mismo tiempo', () => {
  const documentos = { findOne: jest.fn(), findOneBy: jest.fn(), update: jest.fn() };
  const tipos = { findOneBy: () => Promise.resolve({ id: 1, codigo: 'OTR', campos: [] }) };
  const insertar = jest.fn();
  const dataSource = {
    getRepository: () => ({ findOneBy: () => Promise.resolve({ id: 'dep' }) }),
    transaction: (fn: (tx: unknown) => Promise<void>) => fn({ insert: insertar }),
  };
  const storage = { subir: jest.fn() };
  const acceso = { exigir: jest.fn(), exigirTipo: jest.fn(), puedeAprobar: () => Promise.resolve(false) };
  const servicio = new DocumentosService(
    documentos as never,
    {} as never,
    tipos as never,
    dataSource as never,
    storage as never,
    acceso as never,
  );
  const escaneo = () =>
    servicio.importarEscaneo(PDF, 'a.pdf', { departamentoId: 'dep', carpetaId: null, origen: 'xerox' });

  beforeEach(() => {
    jest.resetAllMocks();
    // la revisión previa no lo ve; después del choque sí
    documentos.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'ganador' });
  });

  it('importar: responde REPETIDO con el documento que ganó, sin guardar el archivo', async () => {
    insertar.mockRejectedValueOnce(choque(UQ_DOCUMENTO_ARCHIVO));
    await expect(escaneo()).resolves.toEqual({ estado: 'REPETIDO', documentoId: 'ganador' });
    expect(storage.subir).not.toHaveBeenCalled();
  });

  it('subir a mano: 409', async () => {
    insertar.mockRejectedValueOnce(choque(UQ_DOCUMENTO_ARCHIVO));
    const archivo = { buffer: PDF, size: PDF.length, originalname: 'a.pdf' } as Express.Multer.File;
    await expect(servicio.subir(archivo, { departamentoId: 'dep' }, {} as never)).rejects.toThrow(ConflictException);
  });

  it('otro error de la base de datos no se disfraza de repetido', async () => {
    insertar.mockRejectedValueOnce(choque('otro_indice'));
    await expect(escaneo()).rejects.toThrow(QueryFailedError);
  });

  it('restaurar de la papelera un archivo que ya volvieron a subir: 409', async () => {
    documentos.findOneBy.mockResolvedValueOnce({ id: 'd1', eliminadoEn: new Date(), carpetaId: null });
    documentos.update.mockRejectedValueOnce(choque(UQ_DOCUMENTO_ARCHIVO));
    await expect(servicio.restaurar('d1')).rejects.toThrow(ConflictException);
  });
});
