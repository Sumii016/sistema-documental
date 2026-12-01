import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Aprobación del jefe:
 *  1. documentos.estado_aprobacion: un documento nuevo queda PENDIENTE hasta que el jefe
 *     de SU departamento lo apruebe (o lo rechace con un motivo).
 *     Los que ya existían quedan APROBADO (la regla aplica de aquí en adelante).
 *  2. solicitudes_edicion: para editar un documento aprobado, el usuario pide permiso
 *     con una justificación; el jefe la aprueba o la rechaza; se usa UNA sola vez.
 *
 * Nada se borra: la app solo puede SELECT, INSERT y UPDATE (historial completo).
 */
export class AprobacionDocumentos1795300000000 implements MigrationInterface {
  name = 'AprobacionDocumentos1795300000000';

  public async up(q: QueryRunner): Promise<void> {
    // ---------- 1. Estado de aprobación del documento ----------
    // DEFAULT 'APROBADO' al agregar la columna = todos los documentos existentes quedan aprobados
    await q.query(`
      ALTER TABLE documentos
        ADD COLUMN estado_aprobacion varchar(10)  NOT NULL DEFAULT 'APROBADO',
        ADD COLUMN revisado_por      uuid         NULL REFERENCES usuarios(id),
        ADD COLUMN revisado_en       timestamptz  NULL,
        ADD COLUMN motivo_rechazo    varchar(500) NULL,
        ADD CONSTRAINT chk_documentos_estado_aprobacion
          CHECK (estado_aprobacion IN ('PENDIENTE', 'APROBADO', 'RECHAZADO')),
        -- rechazado SIEMPRE lleva motivo (la BD lo garantiza aunque el código falle)
        ADD CONSTRAINT chk_documentos_motivo_rechazo
          CHECK (estado_aprobacion <> 'RECHAZADO' OR length(trim(motivo_rechazo)) >= 5)
    `);
    // de aquí en adelante, lo nuevo entra pendiente (el código decide si se auto-aprueba)
    await q.query(`ALTER TABLE documentos ALTER COLUMN estado_aprobacion SET DEFAULT 'PENDIENTE'`);
    // índice parcial: solo los que esperan revisión (pocos), para la bandeja del jefe
    await q.query(`
      CREATE INDEX idx_documentos_por_aprobar ON documentos (departamento_id, subido_en)
       WHERE estado_aprobacion <> 'APROBADO' AND eliminado_en IS NULL
    `);

    // ---------- 2. Solicitudes de edición ----------
    await q.query(`
      CREATE TABLE solicitudes_edicion (
        id              uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
        documento_id    uuid         NOT NULL REFERENCES documentos(id),
        departamento_id uuid         NOT NULL REFERENCES departamentos(id),
        solicitado_por  uuid         NOT NULL REFERENCES usuarios(id),
        justificacion   varchar(500) NOT NULL,
        estado          varchar(10)  NOT NULL DEFAULT 'PENDIENTE',
        creado_en       timestamptz  NOT NULL DEFAULT now(),
        revisado_por    uuid         NULL REFERENCES usuarios(id),
        revisado_en     timestamptz  NULL,
        motivo_rechazo  varchar(500) NULL,
        usada_en        timestamptz  NULL,
        CONSTRAINT chk_solicitudes_estado
          CHECK (estado IN ('PENDIENTE', 'APROBADA', 'RECHAZADA', 'USADA')),
        CONSTRAINT chk_solicitudes_justificacion CHECK (length(trim(justificacion)) >= 10),
        CONSTRAINT chk_solicitudes_motivo
          CHECK (estado <> 'RECHAZADA' OR length(trim(motivo_rechazo)) >= 5)
      )
    `);
    // una persona no puede tener 2 solicitudes "abiertas" para el mismo documento
    await q.query(`
      CREATE UNIQUE INDEX uq_solicitud_abierta ON solicitudes_edicion (documento_id, solicitado_por)
       WHERE estado IN ('PENDIENTE', 'APROBADA')
    `);
    await q.query(`
      CREATE INDEX idx_solicitudes_pendientes ON solicitudes_edicion (departamento_id, creado_en)
       WHERE estado = 'PENDIENTE'
    `);

    // historial: se crea y se actualiza, nunca se borra
    await q.query(`GRANT SELECT, INSERT, UPDATE ON solicitudes_edicion TO docs_app`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE IF EXISTS solicitudes_edicion`);
    await q.query(`DROP INDEX IF EXISTS idx_documentos_por_aprobar`);
    await q.query(`
      ALTER TABLE documentos
        DROP CONSTRAINT IF EXISTS chk_documentos_motivo_rechazo,
        DROP CONSTRAINT IF EXISTS chk_documentos_estado_aprobacion,
        DROP COLUMN IF EXISTS motivo_rechazo,
        DROP COLUMN IF EXISTS revisado_en,
        DROP COLUMN IF EXISTS revisado_por,
        DROP COLUMN IF EXISTS estado_aprobacion
    `);
  }
}