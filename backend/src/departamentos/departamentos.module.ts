import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { Usuario } from '../usuarios/usuario.entity';
import { AccesoService } from './acceso.service';
import { Departamento } from './departamento.entity';
import { DepartamentosController } from './departamentos.controller';
import { DepartamentosService } from './departamentos.service';
import { UsuarioDepartamento } from './usuario-departamento.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([Departamento, UsuarioDepartamento, Usuario]),
    AuditoriaModule,
  ],
  controllers: [DepartamentosController],
  providers: [AccesoService, DepartamentosService],
  exports: [TypeOrmModule, AccesoService],
})
export class DepartamentosModule {}