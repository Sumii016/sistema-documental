import { MigrationInterface, QueryRunner } from "typeorm";

export class DocumentosPorDepartamento1793903539428 implements MigrationInterface {

    public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. departamento "general" para los documentos que ya existen (facturas de prueba)
    await queryRunner.query(`INSERT INTO departamentos (nombre) VALUES ('General')`);

    // 1. columnas nuevas
    await queryRunner.query(`
        ALTER TABLE documentos
        ADD COLUMN departamento_id  uuid REFERENCES departamentos(id),
        ADD COLUMN carpeta_id       uuid,
        ADD COLUMN eliminado_por    uuid REFERENCES usuarios(id),
        ADD COLUMN numero_documento varchar(50),
        ADD COLUMN rtn              varchar(14),
        ADD COLUMN estado_lectura   varchar(20) NOT NULL DEFAULT 'PENDIENTE',
        ADD COLUMN leido_en         timestamptz
    `);

    // 3. llenar las filas existentes y luego volver obligatorio el departamento
    await queryRunner.query(`
        UPDATE documentos
        SET departamento_id = (SELECT id FROM departamentos WHERE nombre = 'General'),
        estado_lectura  = 'NO_APLICA'
    `);
    await queryRunner.query(`ALTER TABLE documentos ALTER COLUMN departamento_id SET NOT NULL`);

    // 4. reglas
    await queryRunner.query(`
        ALTER TABLE documentos
        -- La carpeta debe ser del MISMO departamento que el documento
        ADD CONSTRAINT fk_documentos_carpeta FOREIGN KEY (carpeta_id, departamento_id)
          REFERENCES carpetas (id, departamento_id),
        ADD CONSTRAINT chk_documentos_papelera CHECK ((eliminado_en IS NULL) = (eliminado_por IS NULL)),
        ADD CONSTRAINT chk_documentos_rtn CHECK (rtn IS NULL OR rtn ~ '^[0-9]{14}$'),
        ADD CONSTRAINT chk_documentos_estado_lectura
          CHECK (estado_lectura IN ('PENDIENTE', 'LEIDO', 'ERROR', 'NO_APLICA'))
    `);

    // 5. permitir excel (.xlsx y .xls)
    await queryRunner.query(`ALTER TABLE documentos DROP CONSTRAINT documentos_mime_type_check`);
    await queryRunner.query(`
      ALTER TABLE documentos ADD CONSTRAINT documentos_mime_type_check CHECK (mime_type IN (
        'application/pdf', 'image/jpeg', 'image/png',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/vnd.ms-excel'
      ))
    `);

    // 6. indices para la busqueda (solo documentos fuera de la papelera)
    await queryRunner.query(`CREATE INDEX idx_documentos_carpeta ON documentos (departamento_id, carpeta_id) WHERE eliminado_en IS NULL`);
    await queryRunner.query(`CREATE INDEX idx_documentos_fecha ON documentos (departamento_id, subido_en) WHERE eliminado_en IS NULL`);
    await queryRunner.query(`CREATE INDEX idx_documentos_numero ON documentos (numero_documento) WHERE eliminado_en IS NULL`);
    await queryRunner.query(`CREATE INDEX idx_documentos_rtn ON documentos (rtn) WHERE eliminado_en IS NULL`);
    
    // buscar por parte del nombre del archivo ("proveedor" encuentra "factura-proveedor-x.pdf")
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS pg_trgm`);
    await queryRunner.query(`CREATE INDEX idx_documentos_nombre ON documentos USING gin (lower(nombre_original) gin_trgm_ops) WHERE eliminado_en IS NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX idx_documentos_nombre`);
    await queryRunner.query(`DROP INDEX idx_documentos_rtn`);
    await queryRunner.query(`DROP INDEX idx_documentos_numero`);
    await queryRunner.query(`DROP INDEX idx_documentos_fecha`);
    await queryRunner.query(`DROP INDEX idx_documentos_carpeta`);
    await queryRunner.query(`ALTER TABLE documentos DROP CONSTRAINT documentos_mime_type_check`);
    await queryRunner.query(`
      ALTER TABLE documentos ADD CONSTRAINT documentos_mime_type_check
        CHECK (mime_type IN ('application/pdf', 'image/jpeg', 'image/png'))
    `);
    await queryRunner.query(`
      ALTER TABLE documentos
        DROP COLUMN leido_en, DROP COLUMN estado_lectura, DROP COLUMN rtn,
        DROP COLUMN numero_documento, DROP COLUMN eliminado_por,
        DROP COLUMN carpeta_id, DROP COLUMN departamento_id
    `);
    await queryRunner.query(`DELETE FROM departamentos WHERE nombre = 'General'`);
  }

}
