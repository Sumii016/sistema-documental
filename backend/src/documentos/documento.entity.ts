import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

export const ESTADOS_LECTURA = ['PENDIENTE', 'LEIDO', 'ERROR', 'NO_APLICA'] as const;
export type EstadoLectura = (typeof ESTADOS_LECTURA)[number];

@Entity('documentos')
export class Documento {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tipo_documento_id' })
  tipoDocumentoId!: number;

  @Column({ name: 'departamento_id', type: 'uuid' })
  departamentoId!: string;

  // null = en la raíz del departamento (por ejemplo, las facturas)
  @Column({ name: 'carpeta_id', type: 'uuid', nullable: true })
  carpetaId!: string | null;

  @Column({ name: 'object_key', unique: true })
  objectKey!: string;

  @Column({ name: 'nombre_original' })
  nombreOriginal!: string;

  @Column({ name: 'mime_type' })
  mimeType!: string;

  @Column({ name: 'tamano_bytes', type: 'integer' })
  tamanoBytes!: number;

  @Column({ length: 64 })
  sha256!: string;

  @Column({ name: 'subido_por' })
  subidoPor!: string;

  @Column({ name: 'subido_en', type: 'timestamptz', default: () => 'now()' })
  subidoEn!: Date;

  // lo encuentra la lectura automatica (se puede corregir a mano)
  @Column({ name: 'numero_documento', type: 'varchar', length: 50, nullable: true })
  numeroDocumento!: string | null;

  @Column({ type: 'varchar', length: 14, nullable: true })
  rtn!: string | null;

  @Column({ name: 'estado_lectura', type: 'varchar', length: 20, default: 'PENDIENTE' })
  estadoLectura!: EstadoLectura;

  @Column({ name: 'leido_en', type: 'timestamptz', nullable: true })
  leidoEn!: Date | null;

  // papelera
  @Column({ name: 'eliminado_en', type: 'timestamptz', nullable: true })
  eliminadoEn!: Date | null;

  @Column({ name: 'eliminado_por', type: 'uuid', nullable: true })
  eliminadoPor!: string | null;
}