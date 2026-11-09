import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Documento } from '../documentos/documentos.entity';
import { StorageModule } from '../storage/storage.module';
import { TipoDocumento } from '../tipos-documento/tipo-documento.entity';
import { FacturaPorCobrar } from './factura-por-cobrar.entity';
import { FacturasPorCobrarService } from './facturas-por-cobrar.service';
import { FacturasPorCobrarController } from './facturas-por-cobrar.controller';
import { DepartamentosModule } from '../departamentos/departamentos.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Documento, FacturaPorCobrar, TipoDocumento]),
    StorageModule,
    DepartamentosModule,
  ],
  controllers: [FacturasPorCobrarController],
  providers: [FacturasPorCobrarService],
})
export class FacturasPorCobrarModule {}
