import { Module } from '@nestjs/common';
import { StorageModule } from '../storage/storage.module';
import { ColaLecturaService } from './cola-lectura.service';
import { LecturaService } from './lectura.service';
import { OcrService } from './ocr.service';

@Module({
  imports: [StorageModule],
  providers: [OcrService, LecturaService, ColaLecturaService],
  exports: [LecturaService],
})
export class LecturaModule {}