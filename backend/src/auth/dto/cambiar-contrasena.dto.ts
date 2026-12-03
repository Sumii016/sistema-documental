import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length, Matches } from 'class-validator';
import { MAX_CONTRASENA, MENSAJE_CONTRASENA, MIN_CONTRASENA, PATRON_CONTRASENA } from '../../usuarios/contrasenas';

export class CambiarContrasenaDto {
  @ApiProperty({ format: 'password', description: 'La contraseña que usa ahora' })
  @IsString()
  @Length(1, MAX_CONTRASENA)
  actual!: string;

  @ApiProperty({
    format: 'password',
    minLength: MIN_CONTRASENA,
    maxLength: MAX_CONTRASENA,
    description: 'La contraseña nueva (mismas reglas que al crear el usuario)',
  })
  @IsString()
  @Length(MIN_CONTRASENA, MAX_CONTRASENA, { message: MENSAJE_CONTRASENA })
  @Matches(PATRON_CONTRASENA, { message: MENSAJE_CONTRASENA })
  nueva!: string;
}