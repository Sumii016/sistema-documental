import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { cifrarContrasena, verificarContrasena } from '../usuarios/contrasenas';
import { Usuario } from '../usuarios/usuario.entity';
import { SesionesService } from './sesiones.service';
import { UsuarioSesion } from './sesion-usuario';

@Injectable()
export class AuthService {
  // hash de relleno se usa cuando el correo no existe, para tardar lo mismo
  private readonly hashRelleno = cifrarContrasena(
    'relleno-para-igualar-tiempos',
  );

  constructor(
    @InjectRepository(Usuario) private readonly usuarios: Repository<Usuario>,
    private readonly sesiones: SesionesService,
  ) {}

  async validar(correo: string, contrasena: string): Promise<UsuarioSesion> {
    const usuario = await this.usuarios.findOne({
      where: { correo },
      select: {
        id: true,
        correo: true,
        nombre: true,
        rol: true,
        activo: true,
        passwordHash: true,
      },
    });

    const puedeEntrar = !!usuario && usuario.activo && !!usuario.passwordHash;
    const hash = puedeEntrar ? usuario.passwordHash! : await this.hashRelleno;
    const correcta = await verificarContrasena(contrasena, hash);

    if (!puedeEntrar || !correcta) {
      throw new UnauthorizedException('Correo o contraseña incorrectos');
    }

    await this.usuarios.update(usuario.id, { ultimoAcceso: new Date() });
    return {
      id: usuario.id,
      correo: usuario.correo,
      nombre: usuario.nombre,
      rol: usuario.rol,
    };
  }

  /**
   * la persona cambia SU contrasena, pide la actual: si alguien encuentra la sesion
   * abierta, no puede cambiarla. al terminar se cierran TODAS sus sesiones
   * (el controlador abre una nueva para quien hizo el cambio)
   *
   * si la actual no coincide responde 400, NO 401: un 401 haría que el frontend
   * creyera que se vencio la sesion y la sacara del sistema
   */
  async cambiarContrasena(id: string, actual: string, nueva: string): Promise<void> {
    if (actual === nueva) {
      throw new BadRequestException('La contraseña nueva debe ser distinta de la actual');
    }

    const usuario = await this.usuarios.findOne({
      where: { id },
      select: { id: true, activo: true, passwordHash: true },
    });
    const correcta =
      !!usuario?.activo &&
      !!usuario.passwordHash &&
      (await verificarContrasena(actual, usuario.passwordHash));
    if (!correcta) {
      throw new BadRequestException('La contraseña actual no es correcta');
    }

    await this.usuarios.update(id, { passwordHash: await cifrarContrasena(nueva) });
    // si alguien mas conocia la contrasena anterior, queda fuera de inmediato
    await this.sesiones.cerrarTodas(id);
  }
}