import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccesoService } from './acceso.service';
import { Departamento } from './departamento.entity';
import { UsuarioDepartamento } from './usuario-departamento.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Departamento, UsuarioDepartamento])],
  providers: [AccesoService],
  exports: [TypeOrmModule, AccesoService],
})
export class DepartamentosModule {}