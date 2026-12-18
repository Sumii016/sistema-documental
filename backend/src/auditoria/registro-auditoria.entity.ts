import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

export const ACCIONES = [
  'LOGIN_OK',
  'LOGIN_FALLIDO',
  'LOGOUT',
  'FACTURA_SUBIDA',
  'FACTURA_DESCARGADA',
  'DOCUMENTO_VISTO',
  'DOCUMENTO_SUBIDO',
  'DOCUMENTO_DESCARGADO',
  'DOCUMENTO_ACTUALIZADO',
  'DOCUMENTO_ELIMINADO',
  'DOCUMENTO_RESTAURADO',
  'USUARIO_CREADO',
  'USUARIO_ACTUALIZADO',
  'CONTRASENA_RESTABLECIDA',
  'DEPARTAMENTO_CREADO',
  'DEPARTAMENTO_ACTUALIZADO',
  'MIEMBRO_AGREGADO',
  'MIEMBRO_ACTUALIZADO',
  'MIEMBRO_QUITADO',
  'CARPETA_CREADA',
  'CARPETA_RENOMBRADA',
  'CARPETA_ELIMINADA',
  'CARPETA_RESTAURADA',
  'CARPETA_MOVIDA',
  'CONTRASENA_CAMBIADA',
  'DOCUMENTO_MOVIDO',
  // aprobaciones del jefe
  'DOCUMENTO_APROBADO',
  'DOCUMENTO_RECHAZADO',
  'DOCUMENTO_REENVIADO',
  'EDICION_SOLICITADA',
  'EDICION_APROBADA',
  'EDICION_RECHAZADA',
  'AJUSTES_LECTURA_CAMBIADOS',
  'DOCUMENTO_CLASIFICADO',
  'ESCANER_CONFIGURADO',
  'SAP_CONFIGURADO',
  'MODULO_CREADO',
  'MODULO_ACTUALIZADO',
  'SUBMODULO_CREADO',
  'SUBMODULO_ACTUALIZADO',
] as const;
export type Accion = (typeof ACCIONES)[number];

@Entity('auditoria')
export class RegistroAuditoria {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string; //BIGINT llega como texto, igual que numeric

  @CreateDateColumn({ name: 'ocurrido_en', type: 'timestamptz' })
  ocurridoEn!: Date;

  @Column({ type: 'varchar', nullable: true })
  usuario!: string | null;

  @Column({ type: 'varchar' })
  accion!: Accion;

  @Column({ type: 'varchar', nullable: true })
  entidad!: string | null;

  @Column({ name: 'entidad_id', type: 'varchar', nullable: true })
  entidadId!: string | null;

  @Column({ type: 'jsonb', nullable: true })
  detalle!: Record<string, unknown> | null;

  @Column({ type: 'varchar', nullable: true })
  ip!: string | null;

  @Column({ name: 'id_peticion', type: 'uuid', nullable: true })
  idPeticion!: string | null;
}