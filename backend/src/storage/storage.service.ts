import { GetObjectCommand, HeadBucketCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class StorageService implements OnApplicationShutdown {
  private readonly cliente: S3Client;
  private readonly bucket: string;

  constructor(config: ConfigService) {
    this.bucket = config.getOrThrow<string>('storage.bucket');
    this.cliente = new S3Client({
      region: config.getOrThrow<string>('storage.region'),
      endpoint: config.getOrThrow<string>('storage.endpoint'),
      forcePathStyle: true,
      credentials: {
        accessKeyId: config.getOrThrow<string>('storage.accessKey'),
        secretAccessKey: config.getOrThrow<string>('storage.secretKey'),
      },
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
  }

  async verificarBucket(): Promise<void> {
    await this.cliente.send(new HeadBucketCommand({ Bucket: this.bucket }));
  }

  async subir(clave: string, contenido: Buffer, tipoMime: string): Promise<void> {
    await this.cliente.send(
      new PutObjectCommand({ Bucket: this.bucket, Key: clave, Body: contenido, ContentType: tipoMime }),
    );
  }

  // Lee el archivo completo (máx. 20 MB) para ponerle la marca de agua
  async obtener(clave: string): Promise<Buffer> {
    const respuesta = await this.cliente.send(new GetObjectCommand({ Bucket: this.bucket, Key: clave }));
    if (!respuesta.Body) {
      throw new Error(`El objeto ${clave} está vacío`);
    }
    return Buffer.from(await respuesta.Body.transformToByteArray());
  }

  onApplicationShutdown(): void {
    this.cliente.destroy();
  }
}