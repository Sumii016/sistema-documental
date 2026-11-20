import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Quién ve qué submódulo (tipo de documento):
 *  - departamento_tipos: los submódulos que maneja cada departamento (los asigna el ADMIN)
 *  - miembro_tipos:      cuáles de esos ve cada miembro (los asigna el jefe)
 * El jefe ve todos los de su departamento; "Otro" (OTR) lo ven todos; el ADMIN ve todo.
 *
 * Las dos tablas empiezan VACÍAS: hasta configurarlas, cada usuario ve solo "Otro".
 * Las llaves foráneas compuestas garantizan que un miembro solo reciba submódulos
 * de SU departamento; si el ADMIN quita un submódulo o el jefe quita a la persona,
 * sus asignaciones se van con él (ON DELETE CASCADE). Los documentos no se tocan.
 */
export class SubmodulosPorDepartamento1795130000000 implements MigrationInterface {
  name = 'SubmodulosPorDepartamento1795130000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE departamento_tipos (
        departamento_id   uuid        NOT NULL REFERENCES departamentos(id),
        tipo_documento_id integer     NOT NULL REFERENCES tipos_documento(id),
        asignado_en       timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (departamento_id, tipo_documento_id)
      )
    `);
    await q.query(`
      CREATE TABLE miembro_tipos (
        usuario_id        uuid        NOT NULL,
        departamento_id   uuid        NOT NULL,
        tipo_documento_id integer     NOT NULL,
        asignado_en       timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (usuario_id, departamento_id, tipo_documento_id),
        CONSTRAINT fk_miembro_tipos_miembro FOREIGN KEY (usuario_id, departamento_id)
          REFERENCES usuario_departamentos (usuario_id, departamento_id) ON DELETE CASCADE,
        CONSTRAINT fk_miembro_tipos_departamento FOREIGN KEY (departamento_id, tipo_documento_id)
          REFERENCES departamento_tipos (departamento_id, tipo_documento_id) ON DELETE CASCADE
      )
    `);
    await q.query(`CREATE INDEX idx_miembro_tipos_departamento ON miembro_tipos (departamento_id, tipo_documento_id)`);

    // Son asignaciones (configuración), no documentos: la app puede quitarlas
    await q.query(`GRANT SELECT, INSERT, DELETE ON departamento_tipos, miembro_tipos TO docs_app`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE IF EXISTS miembro_tipos`);
    await q.query(`DROP TABLE IF EXISTS departamento_tipos`);
  }
}
