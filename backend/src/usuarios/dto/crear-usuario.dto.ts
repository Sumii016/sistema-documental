import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsString, Length, Matches, MaxLength } from 'class-validator';
import { MAX_CONTRASENA, MENSAJE_CONTRASENA, MIN_CONTRASENA, PATRON_CONTRASENA } from '../contrasenas';
import { ROLES, type Rol } from '../usuario.entity';

export class CrearUsuarioDto {
  @ApiProperty({ example: 'nuevo@prueba.local ' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLocaleLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(254)
  correo!: string;

  @ApiProperty({ example: 'Nombre Apellido', minLength: 2, maxLength: 100 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(2, 100)
  nombre!: string;

  @ApiProperty({ enum: [...ROLES], example: 'USUARIO' })
  @IsIn(ROLES)
  rol!: Rol;

  @ApiProperty({
    format: 'password',
    minLength: MIN_CONTRASENA,
    maxLength: MAX_CONTRASENA,
    description: 'Contraseña inicial: al menos una letra y un número',
  })
  @IsString()
  @Length(MIN_CONTRASENA, MAX_CONTRASENA, { message: MENSAJE_CONTRASENA })
  @Matches(PATRON_CONTRASENA, { message: MENSAJE_CONTRASENA })
  contrasena!: string;
}