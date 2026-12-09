import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { Carpeta } from '../carpetas/carpeta.entity';
import { DepartamentosModule } from '../departamentos/departamentos.module';
import { LecturaModule } from '../lectura/lectura.module';
import { StorageModule } from '../storage/storage.module';
import { TipoDocumento } from '../tipos-documento/tipo-documento.entity';
import { AprobacionesController } from './aprobaciones.controller';
import { AprobacionesService } from './aprobaciones.service';
import { Documento } from './documentos.entity';
import { DocumentosController } from './documentos.controller';
import { DocumentosService } from './documentos.service';
import { SolicitudEdicion } from './solicitud-edicion.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([Documento, Carpeta, TipoDocumento, SolicitudEdicion]),
    DepartamentosModule,
    AuditoriaModule,
    StorageModule,
    LecturaModule,
  ],
  controllers: [DocumentosController, AprobacionesController],
  providers: [DocumentosService, AprobacionesService],
  exports: [DocumentosService], // el importador de escaneos lo usa
})
export class DocumentosModule {}