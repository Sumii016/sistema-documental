import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Ciclo de vida (máquina de estados):
 *   PENDIENTE --jefe aprueba--> APROBADA --el usuario edita una vez--> USADA
 *   PENDIENTE --jefe rechaza (con motivo)--> RECHAZADA
 * Ningún otro salto es válido (ej. RECHAZADA -> APROBADA): se pide de nuevo.
 */
export const ESTADOS_SOLICITUD = ['PENDIENTE', 'APROBADA', 'RECHAZADA', 'USADA'] as const;
export type EstadoSolicitud = (typeof ESTADOS_SOLICITUD)[number];

@Entity('solicitudes_edicion')
export class SolicitudEdicion {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'documento_id', type: 'uuid' })
  documentoId!: string;

  // copia del departamento del documento: así el jefe filtra su bandeja sin JOIN
  @Column({ name: 'departamento_id', type: 'uuid' })
  departamentoId!: string;

  @Column({ name: 'solicitado_por', type: 'uuid' })
  solicitadoPor!: string;

  @Column({ type: 'varchar', length: 500 })
  justificacion!: string;

  @Column({ type: 'varchar', length: 10, default: 'PENDIENTE' })
  estado!: EstadoSolicitud;

  @CreateDateColumn({ name: 'creado_en', type: 'timestamptz' })
  creadoEn!: Date;

  @Column({ name: 'revisado_por', type: 'uuid', nullable: true })
  revisadoPor!: string | null;

  @Column({ name: 'revisado_en', type: 'timestamptz', nullable: true })
  revisadoEn!: Date | null;

  @Column({ name: 'motivo_rechazo', type: 'varchar', length: 500, nullable: true })
  motivoRechazo!: string | null;

  @Column({ name: 'usada_en', type: 'timestamptz', nullable: true })
  usadaEn!: Date | null;
}