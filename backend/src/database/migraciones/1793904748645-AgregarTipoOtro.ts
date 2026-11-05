import { MigrationInterface, QueryRunner } from "typeorm";

export class AgregarTipoOtro1793904748645 implements MigrationInterface {

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`INSERT INTO tipos_documento (codigo, nombre) VALUES ('OTR', 'Otro')`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DELETE FROM tipos_documento WHERE codigo = 'OTR'`);
    }

}
