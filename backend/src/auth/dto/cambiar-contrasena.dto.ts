import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';
import { MAX_CONTRASENA, MIN_CONTRASENA } from '../../usuarios/contrasenas';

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
  @Length(MIN_CONTRASENA, MAX_CONTRASENA)
  nueva!: string;
}