import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Para poder mover una carpeta a OTRO departamento (solo ADMIN):
 * las llaves que unen subcarpetas y documentos con su carpeta pasan a ON UPDATE CASCADE.
 * Así, al cambiar el departamento de la carpeta, la base de datos cambia en la misma operación
 * el de todas sus subcarpetas y documentos. Nunca quedan mezclados entre departamentos.
 */
export class MoverCarpetasEntreDepartamentos1795200000000 implements MigrationInterface {
  name = 'MoverCarpetasEntreDepartamentos1795200000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE carpetas
        DROP CONSTRAINT fk_carpetas_padre,
        ADD CONSTRAINT fk_carpetas_padre FOREIGN KEY (padre_id, departamento_id)
          REFERENCES carpetas (id, departamento_id) ON UPDATE CASCADE
    `);
    await q.query(`
      ALTER TABLE documentos
        DROP CONSTRAINT fk_documentos_carpeta,
        ADD CONSTRAINT fk_documentos_carpeta FOREIGN KEY (carpeta_id, departamento_id)
          REFERENCES carpetas (id, departamento_id) ON UPDATE CASCADE
    `);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE carpetas
        DROP CONSTRAINT fk_carpetas_padre,
        ADD CONSTRAINT fk_carpetas_padre FOREIGN KEY (padre_id, departamento_id)
          REFERENCES carpetas (id, departamento_id)
    `);
    await q.query(`
      ALTER TABLE documentos
        DROP CONSTRAINT fk_documentos_carpeta,
        ADD CONSTRAINT fk_documentos_carpeta FOREIGN KEY (carpeta_id, departamento_id)
          REFERENCES carpetas (id, departamento_id)
    `);
  }
}