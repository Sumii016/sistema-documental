import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Departamento } from './departamento.entity';
import { UsuarioDepartamento } from './usuario-departamento.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Departamento, UsuarioDepartamento])],
  exports: [TypeOrmModule], // otros modulos podran usar estos repositorios
})
export class DepartamentosModule {}