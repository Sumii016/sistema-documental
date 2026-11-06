import { SetMetadata } from '@nestjs/common';
import { ROLES, type Rol } from '../usuarios/usuario.entity';

export const ROLES_PERMITIDOS = 'rolesPermitidos';

// uso: @Roles('ADMIN') o @Roles('ADMIN', 'USUARIO')
export const Roles = (...roles: Rol[]) => SetMetadata(ROLES_PERMITIDOS, roles);
