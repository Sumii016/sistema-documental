import type { ConfigService } from '@nestjs/config';
import { StorageService } from './storage.service';

// @nestjs/config viene como ESM y jest no lo carga; aquí basta un ConfigService falso
jest.mock('@nestjs/config', () => ({ ConfigService: class {} }));

function crear(endpoint: string | undefined): StorageService {
  const valores: Record<string, string | undefined> = {
    'storage.endpoint': endpoint,
    'storage.region': 'us-east-1',
    'storage.bucket': 'documentos',
    'storage.accessKey': 'a',
    'storage.secretKey': 'b',
  };
  return new StorageService({
    // solo lo que el servicio lee de la configuración
    get: (clave: string) => valores[clave],
    getOrThrow: (clave: string) => valores[clave],
  } as unknown as ConfigService);
}

// lo que el cliente S3 resolvió de la configuración
function opciones(servicio: StorageService): {
  forcePathStyle: boolean;
  isCustomEndpoint: boolean;
} {
  return (
    servicio as unknown as {
      cliente: {
        config: { forcePathStyle: boolean; isCustomEndpoint: boolean };
      };
    }
  ).cliente.config;
}

describe('StorageService (MinIO o Amazon S3)', () => {
  it('con endpoint usa ese servidor y rutas tipo MinIO', () => {
    const o = opciones(crear('http://127.0.0.1:9000'));
    expect(o.isCustomEndpoint).toBe(true);
    expect(o.forcePathStyle).toBe(true);
  });

  it('con endpoint vacío va a Amazon S3', () => {
    for (const vacio of ['', undefined]) {
      const o = opciones(crear(vacio));
      expect(o.isCustomEndpoint).toBe(false);
      expect(o.forcePathStyle).toBe(false);
    }
  });
});
