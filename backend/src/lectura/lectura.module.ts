import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { StorageModule } from '../storage/storage.module';
import { TipoDocumento } from '../tipos-documento/tipo-documento.entity';
import { ColaLecturaService } from './cola-lectura.service';
import { EtiquetasLecturaService } from './etiquetas-lectura.service';
import { LecturaController } from './lectura.controller';
import { LecturaService } from './lectura.service';
import { OcrService } from './ocr.service';

@Module({
  // TipoDocumento: los campos y pistas que configuró el ADMIN
  imports: [StorageModule, TypeOrmModule.forFeature([TipoDocumento])],
  controllers: [LecturaController], // Admin -> Lectura
  providers: [OcrService, LecturaService, ColaLecturaService, EtiquetasLecturaService],
  exports: [LecturaService],
})
export class LecturaModule {}