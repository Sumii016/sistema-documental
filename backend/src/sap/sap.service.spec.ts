import { NotFoundException } from '@nestjs/common';
import type { UsuarioSesion } from '../auth/sesion-usuario';
import { SapService } from './sap.service';

const ctx = { usuario: 'ana@prueba.local', ip: '10.0.0.7', idPeticion: 'p1' };
const usuario: UsuarioSesion = { id: 'u1', correo: 'ana@prueba.local', nombre: 'Ana', rol: 'USUARIO' };

// Jest no carga los módulos ESM de Nest que usan estos archivos
jest.mock('@nestjs/typeorm', () => ({ InjectRepository: () => () => undefined }));
jest.mock('../documentos/documentos.service', () => ({ DocumentosService: class {} }));

describe('SapService', () => {
  const consulta = {
    innerJoin: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    getRawMany: jest.fn(),
  };
  const repositorio = { createQueryBuilder: () => consulta, existsBy: jest.fn() };
  const dataSource = { query: jest.fn(), getRepository: () => repositorio };
  const cliente = { base: () => 'https://sap.prueba', buscar: jest.fn(), descargar: jest.fn() };
  const documentos = { importarDeSap: jest.fn() };
  const auditoria = { registrar: jest.fn() };
  const acceso = {
    exigir: jest.fn(),
    exigirNoHistorico: jest.fn(),
    exigirTipo: jest.fn(),
    departamentosVisibles: jest.fn(),
    filtrarPorTipo: jest.fn(),
    filtrarPorAprobacion: jest.fn(),
  };
  const servicio = new SapService(dataSource as never, cliente as never, documentos as never, acceso as never, auditoria as never);

  beforeEach(() => jest.clearAllMocks());

  it('consultar: de lo que no puede ver solo dice que existe (submódulo y aprobación incluidos)', async () => {
    const fila = { nombre_original: 'f.pdf', departamento: 'Finanzas', estado_aprobacion: 'PENDIENTE', doc_num: '7' };
    dataSource.query
      .mockResolvedValueOnce([
        { ...fila, id: 'visible' },
        { ...fila, id: 'oculto' },
      ])
      .mockResolvedValueOnce([{ doc_id: 'visible', ruta: 'SAP' }]);
    acceso.departamentosVisibles.mockResolvedValueOnce(['dep']);
    consulta.getRawMany.mockResolvedValueOnce([{ id: 'visible' }]);

    const { documentos } = await servicio.consultar({ buscar: '7' }, usuario);

    expect(acceso.filtrarPorTipo).toHaveBeenCalledWith(consulta, usuario);
    expect(acceso.filtrarPorAprobacion).toHaveBeenCalledWith(consulta, usuario);
    expect(documentos[0]).toMatchObject({ id: 'visible', archivo: 'f.pdf', carpeta: 'SAP' });
    expect(Object.values(documentos[1]!).every((v) => v === null)).toBe(true);
  });

  it('traer: con el departamento inactivo se detiene antes de ir a SAP y no anota nada', async () => {
    repositorio.existsBy.mockResolvedValueOnce(false);
    await expect(servicio.traer({ buscar: '7', departamentoId: 'dep', tipo: 'FPR' }, usuario, ctx)).rejects.toThrow(
      NotFoundException,
    );
    expect(cliente.buscar).not.toHaveBeenCalled();
    expect(dataSource.query).not.toHaveBeenCalled();
  });

  it('traer: usa la carpeta del mes en Honduras y la auditoría guarda quién y desde qué IP', async () => {
    repositorio.existsBy.mockResolvedValueOnce(true);
    dataSource.query.mockImplementation((sql: string) => {
      if (sql.includes('FROM tipos_documento')) return Promise.resolve([{ id: 1, codigo: 'FPR', nombre: 'Proveedores' }]);
      return Promise.resolve(sql.includes('INSERT INTO carpetas') ? [{ id: 'carpeta' }] : []);
    });
    cliente.buscar.mockResolvedValueOnce([{ NumeroFacturaSAP: 7, NombreArchivo: 'f.pdf' }]);
    cliente.descargar.mockResolvedValueOnce(Buffer.from('%PDF-'));
    documentos.importarDeSap.mockResolvedValueOnce({ estado: 'SUBIDO', documento: { id: 'doc' } });

    // 31 de diciembre a las 8 p. m. en Honduras: en hora universal ya es enero
    const reloj = jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-01-01T02:00:00Z'));
    await servicio.traer({ buscar: '7', departamentoId: 'dep', tipo: 'FPR' }, usuario, ctx);
    reloj.mockRestore();

    const llamadas = dataSource.query.mock.calls as [string, unknown[]][];
    const creadas = llamadas.filter(([sql]) => sql.includes('INSERT INTO carpetas')).map(([, p]) => p[2]);
    expect(creadas).toEqual(['SAP', '2026', '12 - Diciembre']);
    const registros = auditoria.registrar.mock.calls as [unknown, { accion: string }][];
    expect(registros.map(([, d]) => d.accion)).toEqual(['CARPETA_CREADA', 'CARPETA_CREADA', 'CARPETA_CREADA', 'DOCUMENTO_SUBIDO']);
    for (const [c] of registros) expect(c).toEqual(ctx);
  });
});
