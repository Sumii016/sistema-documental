import { MigrationInterface, QueryRunner } from "typeorm";

export class AgregarCarpetas1793899106987 implements MigrationInterface {

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE carpetas (
            id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            departamento_id     uuid NOT NULL REFERENCES departamentos(id),
            padre_id            uuid,
            nombre              varchar(100) NOT NULL,
            creado_por          uuid NOT NULL REFERENCES usuarios(id),
            creado_en           timestamptz NOT NULL DEFAULT now(),
            eliminado_en        timestamptz,
            eliminado_por       uuid REFERENCES usuarios(id),

            -- Necesario para la llave de abajo
            CONSTRAINT uq_carpetas_id_departamento UNIQUE (id, departamento_id),
            -- La carpeta padre debe ser del MISMO departamento
            CONSTRAINT fk_carpetas_padre FOREIGN KEY (padre_id, departamento_id)
                REFERENCES carpetas (id, departamento_id),
             -- Una carpeta no puede ser su propio padre
            CONSTRAINT chk_carpetas_padre CHECK (padre_id IS NULL OR padre_id <> id),
            -- Nombre sin espacios al inicio o al final, sin / ni \\
            CONSTRAINT chk_carpetas_nombre CHECK (
                nombre = trim(nombre) AND length(nombre) >= 1
                AND position('/' in nombre) = 0 AND position(chr(92) in nombre) = 0
            ),
            -- En la papelera: se sabe cuando Y quien (los dos o ninguno)
            CONSTRAINT chk_carpetas_papelera CHECK ((eliminado_en IS NULL) = (eliminado_por IS NULL))
            )
            `);

            // no repetir nombre dentro de la misma carpeta (sin contar las de la papelera)
            await queryRunner.query(`
                CREATE UNIQUE INDEX uq_carpetas_nombre ON carpetas
                (departamento_id, COALESCE(padre_id, '00000000-0000-0000-0000-000000000000'), lower(nombre))
                WHERE eliminado_en IS NULL
                `);

            // para listar rapido el contenido de una carpeta
            await queryRunner.query(` 
                CREATE INDEX idx_carpetas_padre ON Carpetas (departamento_id, padre_id) WHERE eliminado_en IS NULL
                `);

            // sin DELETE, borrar = mandar a la papelera (UPDATE eliminado_en)
            await queryRunner.query(`GRANT SELECT, INSERT, UPDATE ON carpetas TO docs_app`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE carpetas`);
    }

}
