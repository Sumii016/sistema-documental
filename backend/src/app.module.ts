import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type Redis from 'ioredis';
import { AuditoriaModule } from './auditoria/auditoria.module';
import { AuthModule } from './auth/auth.module';
import { AutenticadoGuard } from './auth/autenticado.guard';
import { RolesGuard } from './auth/roles.guard';
import { AlmacenThrottlerRedis } from './comun/almacen-throttler-redis';
import { configuracion } from './config/configuracion';
import { DatabaseModule } from './database/database.module';
import { HealthModule } from './health/health.module';
import { REDIS, RedisModule } from './redis/redis.module';
import { TiposDocumentoModule } from './tipos-documento/tipos-documento.module';
import { UsuariosModule } from './usuarios/usuarios.module';
import { DepartamentosModule } from './departamentos/departamentos.module';
import { CarpetasModule } from './carpetas/carpetas.module';
import { DocumentosModule } from './documentos/documentos.module';
import { EscaneosModule } from './escaneos/escaneos.module';
import { SapModule } from './sap/sap.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [configuracion] }),
    RedisModule,
    ThrottlerModule.forRootAsync({
      inject: [REDIS],
      useFactory: (redis: Redis) => ({
        throttlers: [{ name: 'default', ttl: 60_000, limit: 100 }],
        storage: new AlmacenThrottlerRedis(redis),
      }),
    }),
    DatabaseModule,
    HealthModule,
    TiposDocumentoModule,
    AuthModule,
    UsuariosModule,
    AuditoriaModule,
    DepartamentosModule,
    CarpetasModule,
    DocumentosModule,
    EscaneosModule, // impresoras que escanean al SGD
    SapModule, // conexión con SAP (adjuntos de facturas de proveedor)
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AutenticadoGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}