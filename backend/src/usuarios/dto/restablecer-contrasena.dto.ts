import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length, Matches } from 'class-validator';
import { MAX_CONTRASENA, MENSAJE_CONTRASENA, MIN_CONTRASENA, PATRON_CONTRASENA } from '../contrasenas';

export class RestablecerContrasenaDto {
  @ApiProperty({
    format: 'password',
    minLength: MIN_CONTRASENA,
    maxLength: MAX_CONTRASENA,
  })
  @IsString()
  @Length(MIN_CONTRASENA, MAX_CONTRASENA, { message: MENSAJE_CONTRASENA })
  @Matches(PATRON_CONTRASENA, { message: MENSAJE_CONTRASENA })
  contrasena!: string;
}