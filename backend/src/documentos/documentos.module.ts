import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { Carpeta } from '../carpetas/carpeta.entity';
import { DepartamentosModule } from '../departamentos/departamentos.module';
import { LecturaModule } from '../lectura/lectura.module';
import { StorageModule } from '../storage/storage.module';
import { TipoDocumento } from '../tipos-documento/tipo-documento.entity';
import { Documento } from './documentos.entity';
import { DocumentosController } from './documentos.controller';
import { DocumentosService } from './documentos.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Documento, Carpeta, TipoDocumento]),
    DepartamentosModule,
    AuditoriaModule,
    StorageModule,
    LecturaModule,
  ],
  controllers: [DocumentosController],
  providers: [DocumentosService],
})
export class DocumentosModule {}