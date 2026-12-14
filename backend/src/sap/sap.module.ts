import { Module } from '@nestjs/common';
import { DepartamentosModule } from '../departamentos/departamentos.module';
import { DocumentosModule } from '../documentos/documentos.module';
import { SapClienteService } from './sap-cliente.service';
import { SapController } from './sap.controller';
import { SapService } from './sap.service';

/** Conexión con SAP: trae los adjuntos de las facturas de proveedor (Admin -> SAP) */
@Module({
  imports: [DocumentosModule, DepartamentosModule],
  controllers: [SapController],
  providers: [SapClienteService, SapService],
})
export class SapModule {}