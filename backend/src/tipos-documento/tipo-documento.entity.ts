import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { CampoDefinido } from './campos';

/** un submodulo: el tipo real de cada documento (facturas cliente, inventario motos..). */
@Entity('tipos_documento')
export class TipoDocumento {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ length: 20, unique: true })
  codigo!: string;

  @Column({ length: 100 })
  nombre!: string;

  @Column({ default: true })
  activo!: boolean;

  /** modulo al que pertenece, null = aparece suelto en el menu (otro) */
  @Column ({ name: 'modulo_id', type: 'integer', nullable: true })
  moduloId!: number | null;

  /** campos propios de este submódulo (los define el ADMIN) */
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  campos!: CampoDefinido[];

  /** palabras que casi siempre trae este documento: sirven para reconocerlo al leerlo */
  @Column({ type: 'text', array: true, default: () => "'{}'" })
  pistas!: string[];

  @CreateDateColumn({ name: 'creado_en', type: 'timestamp' })
  creadoEn!: Date;
}
