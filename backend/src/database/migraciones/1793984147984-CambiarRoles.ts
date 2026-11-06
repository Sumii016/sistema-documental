import { MigrationInterface, QueryRunner } from "typeorm";

export class CambiarRoles1793984147984 implements MigrationInterface {

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE usuarios DROP CONSTRAINT chk_usuarios_rol`);
        // CARGADOR y CONSULTA pasan a USUARIO, lo que puede hacer lo decide su departamento
        await queryRunner.query(`UPDATE usuarios SET rol = 'USUARIO' WHERE rol IN ('CARGADOR', 'CONSULTA')`);
        await queryRunner.query(`ALTER TABLE usuarios ADD CONSTRAINT chk_usuarios_rol CHECK (rol IN ('ADMIN', 'USUARIO'))`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE usuarios DROP CONSTRAINT chk_usuarios_rol`);
        // al revertir no se sabe quien era CARGADOR: todos quedan como CONSULTA (el permiso más bajo)
        await queryRunner.query(`UPDATE usuarios SET rol = 'CONSULTA' WHERE rol = 'USUARIO'`);
        await queryRunner.query(`ALTER TABLE usuarios ADD CONSTRAINT chk_usuarios_rol CHECK (rol IN ('ADMIN', 'CARGADOR', 'CONSULTA'))`);
    }

}
