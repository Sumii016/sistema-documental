import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

/** Una impresora que escanea al SGD: su subcarpeta y a qué departamento (y carpeta) manda */
@Entity('fuentes_escaneo')
export class FuenteEscaneo {
  @PrimaryGeneratedColumn()
  id!: number;

  /** como se ve en pantalla: "Xerox Finanzas (San Pedro Sula)" */
  @Column({ length: 100 })
  nombre!: string;

  /** carpeta donde deja los escaneos, dentro de ESCANEOS_CARPETA: "xerox-finanzas" */
  @Column({ length: 60, unique: true })
  subcarpeta!: string;

  @Column({ name: 'departamento_id', type: 'uuid' })
  departamentoId!: string;

  /** null = la raíz del departamento */
  @Column({ name: 'carpeta_id', type: 'uuid', nullable: true })
  carpetaId!: string | null;

  @Column({ default: true })
  activo!: boolean;

  @Column({ name: 'ultimo_recibido_en', type: 'timestamptz', nullable: true })
  ultimoRecibidoEn!: Date | null;

  @CreateDateColumn({ name: 'creado_en', type: 'timestamptz' })
  creadoEn!: Date;
}
