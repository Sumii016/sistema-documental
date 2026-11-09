import { QueryMethod } from "@nestjs/common";
import { MigrationInterface, QueryRunner } from "typeorm";

export class ColaLectura1794246082427 implements MigrationInterface {

    public async up(queryRunner: QueryRunner): Promise<void> {
        // estado nuevo: PROCESANDO (se esta leyendo en este momento)
        await queryRunner.query(`ALTER TABLE documentos DROP CONSTRAINT chk_documentos_estado_lectura`);
        await queryRunner.query(`
            ALTER TABLE documentos ADD CONSTRAINT chk_documentos_estado_lectura
                CHECK (estado_lectura IN ('PENDIENTE', 'PROCESANDO', 'LEIDO', 'ERROR', 'NO_APLICA'))
        `);
        await queryRunner.query(`
            ALTER TABLE documentos
                ADD COLUMN intentos_lectura    smallint NOT NULL DEFAULT 0,
                ADD COLUMN lectura_iniciada_en timestamptz
        `);
        //la cola encuentra rapido los pocos documentos que esperan lectura
        await queryRunner.query(`
            CREATE INDEX idx_documentos_cola ON documentos (subido_en)
                WHERE estado_lectura IN ('PENDIENTE', 'PROCESANDO') AND eliminado_en IS NULL
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX idx_documentos_cola`);
        await queryRunner.query(`ALTER TABLE documentos DROP COLUMN lectura_iniciada_en, DROP COLUMN intentos_lectura`);
        await queryRunner.query(`UPDATE documentos SET estado_lectura = 'PENDIENTE' WHERE estado_lectura = 'PROCESANDO'`)
        await queryRunner.query(`ALTER TABLE documentos DROP CONSTRAINT chk_documentos_estado_lectura`);
        await queryRunner.query(`
            ALTER TABLE documentos ADD CONSTRAINT chk_documentos_estado_lectura
                CHECK (estado_lectura IN ('PENDIENTE', 'LEIDO', 'ERROR', 'NO_APLICA'))
        `)
    }
}
