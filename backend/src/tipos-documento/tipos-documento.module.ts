import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Modulo } from './modulo.entity';
import { TipoDocumento } from './tipo-documento.entity';
import { TiposDocumentoController } from './tipos-documento.controller';
import { TiposDocumentoService } from './tipos-documento.service';

@Module({
  imports: [TypeOrmModule.forFeature([TipoDocumento, Modulo])],
  controllers: [TiposDocumentoController],
  providers: [TiposDocumentoService],
  exports: [TypeOrmModule, TiposDocumentoService],
})
export class TiposDocumentoModule {}