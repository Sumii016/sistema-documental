import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * "Datos históricos": un departamento especial, solo para el ADMIN (nadie puede ser miembro).
 * Se crea con las carpetas 2021 a 2025; adentro, quien cargue decide sus subcarpetas.
 */
export class DatosHistoricos1795500000000 implements MigrationInterface {
  name = 'DatosHistoricos1795500000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE departamentos ADD COLUMN es_historico boolean NOT NULL DEFAULT false`);
    // solo puede existir UN departamento histórico
    await q.query(
      `CREATE UNIQUE INDEX uq_departamentos_historico ON departamentos (es_historico) WHERE es_historico`,
    );
    await q.query(`INSERT INTO departamentos (nombre, es_historico) VALUES ('Datos históricos', true)`);
    // carpetas por año; creado_por = el primer ADMIN activo (si no hay, no se crean y el ADMIN las hace a mano)
    await q.query(`
      INSERT INTO carpetas (departamento_id, padre_id, nombre, creado_por)
      SELECT d.id, NULL, a::text, u.id
        FROM departamentos d
        CROSS JOIN generate_series(2021, 2025) a
        CROSS JOIN LATERAL (
          SELECT id FROM usuarios WHERE rol = 'ADMIN' AND activo ORDER BY creado_en LIMIT 1
        ) u
       WHERE d.es_historico
    `);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(
      `DELETE FROM carpetas WHERE departamento_id IN (SELECT id FROM departamentos WHERE es_historico)`,
    );
    await q.query(`DELETE FROM departamentos WHERE es_historico`);
    await q.query(`DROP INDEX IF EXISTS uq_departamentos_historico`);
    await q.query(`ALTER TABLE departamentos DROP COLUMN IF EXISTS es_historico`);
  }
}