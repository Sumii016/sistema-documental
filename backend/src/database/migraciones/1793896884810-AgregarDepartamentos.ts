import { MigrationInterface, QueryRunner } from "typeorm";

export class AgregarDepartamentos1793896884810 implements MigrationInterface {

    public async up(queryRunner: QueryRunner): Promise<void> {
    // departamentos de la empresa (contabilidas, bodega, ect..)
    await queryRunner.query(`
            CREATE TABLE departamentos (
            id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            nombre          varchar(100) NOT NULL,
            activo          boolean NOT NULL DEFAULT true,
            creado_en       timestamptz NOT NULL DEFAULT now(),
            CONSTRAINT      chk_departamentos_nombre CHECK (length(trim(nombre)) >= 2)
            )
        `);
        // sin nombres repetidos aunque cambien mayusculas ("Bodega" = "bodega")
        await queryRunner.query(`CREATE UNIQUE INDEX uq_departamentos_nombre ON departamentos (lower(nombre))`);

        // quien pertenece a que departamento y con que permisos 
        await queryRunner.query(`
            CREATE TABLE usuario_departamentos (
            usuario_id            uuid NOT NULL REFERENCES usuarios(id),
            departamento_id       uuid NOT NULL REFERENCES departamentos(id),
            es_jefe               boolean NOT NULL DEFAULT false,
            puede_subir           boolean NOT NULL DEFAULT true,
            puede_descargar       boolean NOT NULL DEFAULT true,
            puede_crear_carpetas  boolean NOT NULL DEFAULT false,
            asignado_en           timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY (usuario_id, departamento_id)
            )
        `);
        await queryRunner.query(`CREATE INDEX idx_usuario_departamentos_departamento ON usuario_departamentos (departamento_id)`);


        // permisos de la API: sin DELETE en departamentos (se desactivan).
        // en usuario_departamento si, para poder sacar a alguien de un departamento (queda en auditoria).
        await queryRunner.query(`GRANT SELECT, INSERT, UPDATE ON departamentos TO docs_app`);
        await queryRunner.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON usuario_departamentos TO docs_app`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE usuario_departamentos`);
        await queryRunner.query(`DROP TABLE departamentos`);
    }
}
