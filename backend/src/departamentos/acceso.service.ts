import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { UsuarioSesion } from '../auth/sesion-usuario';
import { type Permiso, tienePermiso } from './permisos';
import { UsuarioDepartamento } from './usuario-departamento.entity';

@Injectable()
export class AccesoService {
  constructor(
    @InjectRepository(UsuarioDepartamento)
    private readonly membresias: Repository<UsuarioDepartamento>,
  ) {}

  /** Ids de los departamentos que el usuario puede ver. null = todos (ADMIN). */
  async departamentosVisibles(usuario: UsuarioSesion): Promise<string[] | null> {
    if (usuario.rol === 'ADMIN') return null;
    const filas = await this.membresias.find({
      where: { usuarioId: usuario.id, departamento: { activo: true } },
      relations: { departamento: true },
    });
    return filas.map((f) => f.departamentoId);
  }

  /**
   * lanza error si el usuario no puede hacer esa accion en ese departamento.
   * - No es del departamento -> 404 (ni siquiera se revela que existe)
   * - Es del departamento pero no tiene el permiso -> 403
   */
  async exigir(usuario: UsuarioSesion, departamentoId: string, permiso: Permiso): Promise<void> {
    if (usuario.rol === 'ADMIN') return;

    const membresia = await this.membresias.findOne({
      where: { usuarioId: usuario.id, departamentoId, departamento: { activo: true } },
      relations: { departamento: true },
    });
    if (!membresia) {
      throw new NotFoundException('No encontrado');
    }
    if (!tienePermiso(membresia, permiso)) {
      throw new ForbiddenException('No tiene permiso para esta acción');
    }
  }
}