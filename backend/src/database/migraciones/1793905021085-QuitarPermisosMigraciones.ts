import { MigrationInterface, QueryRunner } from "typeorm";

export class QuitarPermisosMigraciones1793905021085 implements MigrationInterface {

    public async up(queryRunner: QueryRunner): Promise<void> {
         // La API no necesita ver ni tocar el historial de migraciones
         await queryRunner.query(`REVOKE ALL ON migraciones FROM docs_app`);
         await queryRunner.query(`REVOKE ALL ON SEQUENCE migraciones_id_seq FROM docs_app`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
         await queryRunner.query(`GRANT SELECT, INSERT, UPDATE ON migraciones TO docs_app`);
         await queryRunner.query(`GRANT SELECT, USAGE ON SEQUENCE migraciones_id_seq TO docs_app`);
    }

}
