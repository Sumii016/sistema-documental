import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Carpeta } from './carpeta.entity';

@Module({ 
    imports: [TypeOrmModule.forFeature([Carpeta])],
    exports: [TypeOrmModule],
})
export class CarpetasModule {}