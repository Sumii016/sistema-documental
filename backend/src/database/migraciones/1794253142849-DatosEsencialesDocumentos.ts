import { MigrationInterface, QueryRunner } from 'typeorm';

export class DatosEsencialesDocumentos1794253142849 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE documentos
        ADD COLUMN nombre_tercero  varchar(150),
        ADD COLUMN fecha_documento date
    `);
    // las facturas pasan a ser documentos tipo FAC: se copian sus datos esenciales
    await queryRunner.query(`
      UPDATE documentos d
         SET numero_documento = COALESCE(d.numero_documento, f.numero_factura),
             rtn = COALESCE(d.rtn, CASE
                     WHEN regexp_replace(f.cliente_rtn, '[^0-9]', '', 'g') ~ '^[0-9]{14}$'
                     THEN regexp_replace(f.cliente_rtn, '[^0-9]', '', 'g') END),
             nombre_tercero = COALESCE(d.nombre_tercero, left(f.cliente_nombre, 150)),
             fecha_documento = COALESCE(d.fecha_documento, f.fecha_emision)
        FROM facturas_por_cobrar f
       WHERE f.documento_id = d.id
    `);
    // buscar por parte del nombre del cliente o proveedor
    await queryRunner.query(`
      CREATE INDEX idx_documentos_nombre_tercero ON documentos
        USING gin (lower(nombre_tercero) gin_trgm_ops) WHERE eliminado_en IS NULL
    `);
    // la tabla vieja queda solo como respaldo historico: la API ya no la modifica
    await queryRunner.query(`REVOKE INSERT, UPDATE ON facturas_por_cobrar FROM docs_app`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`GRANT INSERT, UPDATE ON facturas_por_cobrar TO docs_app`);
    await queryRunner.query(`DROP INDEX idx_documentos_nombre_tercero`);
    await queryRunner.query(`ALTER TABLE documentos DROP COLUMN fecha_documento, DROP COLUMN nombre_tercero`);
  }
}