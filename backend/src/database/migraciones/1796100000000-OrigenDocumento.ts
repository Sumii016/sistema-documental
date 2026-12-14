import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * De dónde vino un documento que no subió una persona (por ahora: SAP).
 * Se guarda tal cual lo que respondió el otro sistema, para verlo en el detalle del documento.
 * null = lo subió una persona (o una impresora).
 */
export class OrigenDocumento1796100000000 implements MigrationInterface {
  name = 'OrigenDocumento1796100000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE documentos ADD COLUMN origen jsonb NULL`);
    await q.query(
      `ALTER TABLE documentos ADD CONSTRAINT ck_documentos_origen_objeto
         CHECK (origen IS NULL OR jsonb_typeof(origen) = 'object')`,
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE documentos DROP CONSTRAINT IF EXISTS ck_documentos_origen_objeto`);
    await q.query(`ALTER TABLE documentos DROP COLUMN IF EXISTS origen`);
  }
}