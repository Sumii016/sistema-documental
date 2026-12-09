import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Campos propios de cada submódulo (contrato, expediente…) y "pistas" para reconocerlo.
 *  - tipos_documento.campos: la definición que hace el ADMIN (nombre, tipo, obligatorio, cómo aparece en el papel)
 *  - tipos_documento.pistas: palabras que casi siempre trae ese documento ("CONTRATO DE", "CLÁUSULA")
 *  - documentos.datos: los valores de esos campos para cada documento
 * JSONB: agregar un tipo de documento nuevo NO necesita otra migración.
 */
export class CamposPorTipo1795600000000 implements MigrationInterface {
  name = 'CamposPorTipo1795600000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE tipos_documento ADD COLUMN campos jsonb NOT NULL DEFAULT '[]'::jsonb`);
    await q.query(`ALTER TABLE tipos_documento ADD COLUMN pistas text[] NOT NULL DEFAULT '{}'`);
    await q.query(
      `ALTER TABLE tipos_documento ADD CONSTRAINT ck_tipos_campos_lista CHECK (jsonb_typeof(campos) = 'array')`,
    );

    await q.query(`ALTER TABLE documentos ADD COLUMN datos jsonb NOT NULL DEFAULT '{}'::jsonb`);
    await q.query(
      `ALTER TABLE documentos ADD CONSTRAINT ck_documentos_datos_objeto CHECK (jsonb_typeof(datos) = 'object')`,
    );
    // índice GIN: búsquedas exactas por campo (datos @> '{"numero_contrato":"C-01"}')
    await q.query(`CREATE INDEX idx_documentos_datos ON documentos USING gin (datos jsonb_path_ops)`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP INDEX IF EXISTS idx_documentos_datos`);
    await q.query(`ALTER TABLE documentos DROP CONSTRAINT IF EXISTS ck_documentos_datos_objeto`);
    await q.query(`ALTER TABLE documentos DROP COLUMN IF EXISTS datos`);
    await q.query(`ALTER TABLE tipos_documento DROP CONSTRAINT IF EXISTS ck_tipos_campos_lista`);
    await q.query(`ALTER TABLE tipos_documento DROP COLUMN IF EXISTS pistas`);
    await q.query(`ALTER TABLE tipos_documento DROP COLUMN IF EXISTS campos`);
  }
}
