import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * "Por clasificar": lo que se sube como "Otro" (sobre todo en carga masiva) y al leerlo
 * el sistema reconoce que parece otro tipo (contrato, expediente…).
 * Se GUARDA la sugerencia; nunca se cambia el tipo sola: una persona la acepta o la descarta.
 */
export class TipoSugerido1795800000000 implements MigrationInterface {
  name = 'TipoSugerido1795800000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE documentos ADD COLUMN tipo_sugerido_id integer NULL REFERENCES tipos_documento(id)`,
    );
    await q.query(`ALTER TABLE documentos ADD COLUMN motivo_sugerencia varchar(300) NULL`);
    // la bandeja solo busca los que tienen sugerencia (pocos): índice parcial
    await q.query(
      `CREATE INDEX idx_documentos_por_clasificar ON documentos (departamento_id, subido_en)
        WHERE tipo_sugerido_id IS NOT NULL AND eliminado_en IS NULL`,
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP INDEX IF EXISTS idx_documentos_por_clasificar`);
    await q.query(`ALTER TABLE documentos DROP COLUMN IF EXISTS motivo_sugerencia`);
    await q.query(`ALTER TABLE documentos DROP COLUMN IF EXISTS tipo_sugerido_id`);
  }
}