import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { DepartamentosModule } from '../departamentos/departamentos.module';
import { Carpeta } from './carpeta.entity';
import { CarpetasController } from './carpetas.controller';
import { CarpetasService } from './carpetas.service';

@Module({
  imports: [TypeOrmModule.forFeature([Carpeta]), DepartamentosModule, AuditoriaModule],
  controllers: [CarpetasController],
  providers: [CarpetasService],
  exports: [TypeOrmModule, CarpetasService],
})
export class CarpetasModule {}