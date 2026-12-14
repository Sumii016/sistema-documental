import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

export const ESTADOS_LECTURA = [
  'PENDIENTE', // en la cola del OCR
  'PROCESANDO', // se esta leyendo ahora
  'LEIDO',
  'ERROR',
  'NO_APLICA', // excel, o datos escritos a mano
] as const;
export type EstadoLectura = (typeof ESTADOS_LECTURA)[number];


/** aprobacion del jefe de SU departamento (los documentos viejos quedaron APROBADO) */
export const ESTADOS_APROBACION = ['PENDIENTE', 'APROBADO', 'RECHAZADO'] as const;
export type EstadoAprobacion = (typeof ESTADOS_APROBACION)[number];


@Entity('documentos')
export class Documento {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tipo_documento_id' })
  tipoDocumentoId!: number;

  @Column({ name: 'departamento_id', type: 'uuid' })
  departamentoId!: string;

  // null = en la raiz del departamento (por ejemplo, las facturas)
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

  // datos que encuentra la lectura automatica (se pueden corregir a mano)
  @Column({ name: 'numero_documento', type: 'varchar', length: 50, nullable: true })
  numeroDocumento!: string | null;

  @Column({ type: 'varchar', length: 14, nullable: true })
  rtn!: string | null;

  // cliente, proveedor o beneficiario que aparece en el documento
  @Column({ name: 'nombre_tercero', type: 'varchar', length: 150, nullable: true })
  nombreTercero!: string | null;

  // La fecha que trae el documento (aaaa-mm-dd); distinta de subidoEn
  @Column({ name: 'fecha_documento', type: 'date', nullable: true })
  fechaDocumento!: string | null;

  @Column({ name: 'codigo_cliente', type: 'varchar', length: 30, nullable: true })
  codigoCliente!: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  vendedor!: string | null;

  @Column({ name: 'tipo_venta', type: 'varchar', length: 40, nullable: true })
  tipoVenta!: string | null;

  @Column({ name: 'orden_compra', type: 'varchar', length: 50, nullable: true })
  ordenCompra!: string | null;

  /** valores de los campos propios del submódulo: { "numero_contrato": "C-2026-045" } */
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  datos!: Record<string, string>;

  /** "Por clasificar": el tipo que el sistema reconoció al leerlo (solo en los subidos como "Otro") */
  @Column({ name: 'tipo_sugerido_id', type: 'integer', nullable: true })
  tipoSugeridoId!: number | null;

  @Column({ name: 'motivo_sugerencia', type: 'varchar', length: 300, nullable: true })
  motivoSugerencia!: string | null;

  /** de dónde vino si no lo subió una persona: { fuente: 'SAP', docNum, respuesta: <lo que respondió SAP> } */
  // Lo que respondió el sistema de origen (ej. SAP). Es JSON libre, por eso "any".
  @Column({ type: 'jsonb', nullable: true })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  origen!: Record<string, any> | null;
  
  @Column({ name: 'estado_lectura', type: 'varchar', length: 20, default: 'PENDIENTE' })
  estadoLectura!: EstadoLectura;

  @Column({ name: 'leido_en', type: 'timestamptz', nullable: true })
  leidoEn!: Date | null;

  @Column({ name: 'intentos_lectura', type: 'smallint', default: 0 })
  intentosLectura!: number;

  @Column({ name: 'lectura_iniciada_en', type: 'timestamptz', nullable: true })
  lecturaIniciadaEn!: Date | null;

  // papelera
  @Column({ name: 'eliminado_en', type: 'timestamptz', nullable: true })
  eliminadoEn!: Date | null;

  @Column({ name: 'eliminado_por', type: 'uuid', nullable: true })
  eliminadoPor!: string | null;

  // aprobación del jefe
  @Column({ name: 'estado_aprobacion', type: 'varchar', length: 10, default: 'PENDIENTE' })
  estadoAprobacion!: EstadoAprobacion;

  @Column({ name: 'revisado_por', type: 'uuid', nullable: true })
  revisadoPor!: string | null;

  @Column({ name: 'revisado_en', type: 'timestamptz', nullable: true })
  revisadoEn!: Date | null;

  @Column({ name: 'motivo_rechazo', type: 'varchar', length: 500, nullable: true })
  motivoRechazo!: string | null;
}