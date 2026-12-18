const query = jest.fn();
const destroy = jest.fn();
const redis = { smembers: jest.fn(), del: jest.fn(), disconnect: jest.fn() };

jest.mock('../database/data-source', () => ({
  __esModule: true,
  default: { initialize: jest.fn(), query, destroy },
}));
jest.mock('ioredis', () => ({ Redis: jest.fn(() => redis) }));
jest.mock('../redis/redis.module', () => ({ REDIS: 'REDIS' }));
jest.mock('../config/configuracion', () => ({ configuracion: () => ({ redis: {} }) }));
jest.mock('node:readline/promises', () => ({
  createInterface: () => ({ question: () => Promise.resolve('ana@prueba.local'), close: jest.fn() }),
}));
jest.mock('./terminal', () => ({ preguntarOculto: () => Promise.resolve('ClaveNueva12345') }));

// El script se ejecuta al importarlo; termina al desconectarse de la base
async function ejecutar() {
  const fin = new Promise((resolve) => destroy.mockImplementation(() => void setImmediate(resolve)));
  jest.isolateModules(() => void require('./cambiar-contrasena'));
  await fin;
}

describe('usuario:cambiar-contrasena', () => {
  const salir = jest.spyOn(process, 'exit').mockImplementation(() => undefined as never);
  const errores = jest.spyOn(console, 'error').mockImplementation();
  jest.spyOn(console, 'log').mockImplementation();

  beforeEach(() => {
    jest.clearAllMocks();
    query.mockResolvedValue([[{ id: 'u1' }]]);
  });

  it('cierra las sesiones abiertas del usuario', async () => {
    redis.smembers.mockResolvedValue(['a', 'b']);
    await ejecutar();
    expect(redis.del).toHaveBeenCalledWith('sesion:a', 'sesion:b');
    expect(redis.disconnect).toHaveBeenCalled();
    expect(salir).not.toHaveBeenCalled();
  });

  it('si Redis falla, avisa que las sesiones siguen abiertas y termina con error', async () => {
    redis.smembers.mockRejectedValue(new Error('sin conexión'));
    await ejecutar();
    expect(errores).toHaveBeenCalledWith(expect.stringContaining('sus sesiones siguen abiertas'));
    expect(salir).toHaveBeenCalledWith(1);
  });
});
