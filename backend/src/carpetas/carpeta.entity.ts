import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

// padreId = null -> carpeta raiz del departamento
@Entity('carpetas')
export class Carpeta {
    @PrimaryGeneratedColumn('uuid')
    id!: string;

    @Column({ name: 'departamento_id', type: 'uuid' })
    departamentoId!: string;
    
    @Column({ name: 'padre_id', type: 'uuid', nullable: true })
    padreId!: string | null;

    @Column({ length: 100 })
    nombre!: string;

    @Column({ name: 'creado_por', type: 'uuid' })
    creadoPor!: string;

    @CreateDateColumn({ name: 'creado_en', type: 'timestamptz' })
    creadoEn!: Date;

    @Column({ name: 'eliminado_en', type: 'timestamptz', nullable: true })
    eliminadoEn!: Date | null;

    @Column({ name: 'eliminado_por', type: 'uuid', nullable: true })
    eliminadoPor!: string | null;
}