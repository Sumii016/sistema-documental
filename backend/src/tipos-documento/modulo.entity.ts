import { create } from "domain";
import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

/** un grupo de tipos de documento (facturas, pagos, inventario..) nunca se borra solo se desactiva */
@Entity('modulos')
export class Modulo {
    @PrimaryGeneratedColumn({ type: 'integer' })
    id!: number;

    @Column({ length: 100 })
    nombre!: string;

    /** posicion en el menu (menor = mas arriba) */
    @Column({ type: 'smallint', default: 0 })
    orden!: number;

    @Column({ default: true })
    activo!: boolean;

    @CreateDateColumn({ name: 'creado_en', type: 'timestamp' })
    creadoEn!: Date; 
}