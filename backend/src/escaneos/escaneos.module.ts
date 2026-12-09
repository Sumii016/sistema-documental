import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Carpeta } from '../carpetas/carpeta.entity';
import { Departamento } from '../departamentos/departamento.entity';
import { DocumentosModule } from '../documentos/documentos.module';
import { EscaneosController } from './escaneos.controller';
import { EscaneosService } from './escaneos.service';
import { FuenteEscaneo } from './fuente-escaneo.entity';
import { ImportadorEscaneosService } from './importador-escaneos.service';

/** Impresoras que escanean al SGD (Admin -> Escáneres) y el importador que revisa sus carpetas */
@Module({
  imports: [TypeOrmModule.forFeature([FuenteEscaneo, Departamento, Carpeta]), DocumentosModule],
  controllers: [EscaneosController],
  providers: [EscaneosService, ImportadorEscaneosService],
})
export class EscaneosModule {}
