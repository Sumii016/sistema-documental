import type { UsuarioSesion } from '../auth/sesion-usuario';
import { AprobacionesService } from './aprobaciones.service';

// Jest no carga los módulos ESM de Nest que usan estos archivos
jest.mock('@nestjs/typeorm', () => ({ InjectRepository: () => () => undefined }));

describe('AprobacionesService.pendientes', () => {
  const query = jest.fn().mockResolvedValue([]);
  const acceso = { departamentosQueAprueba: jest.fn() };
  const servicio = new AprobacionesService({} as never, {} as never, { query } as never, acceso as never);
  const usuario = (rol: UsuarioSesion['rol']): UsuarioSesion => ({ id: 'u1', correo: 'ana@prueba.local', nombre: 'Ana', rol });

  beforeEach(() => query.mockClear());

  it('filtra los submódulos en el SQL, antes del LIMIT', async () => {
    acceso.departamentosQueAprueba.mockResolvedValue(['d1']);
    await servicio.pendientes(usuario('USUARIO'));
    expect(query).toHaveBeenCalledTimes(2); // documentos y solicitudes
    for (const [sql, parametros] of query.mock.calls as [string, unknown[]][]) {
      expect(sql).toMatch(/ud\.usuario_id = \$2[\s\S]*miembro_tipos[\s\S]*LIMIT 200/);
      expect(parametros).toEqual([['d1'], 'u1']);
    }
  });

  it('el ADMIN ve todos los submódulos', async () => {
    acceso.departamentosQueAprueba.mockResolvedValue(null);
    await servicio.pendientes(usuario('ADMIN'));
    for (const [, parametros] of query.mock.calls as [string, unknown[]][]) expect(parametros).toEqual([null, null]);
  });
});
