import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * El mismo archivo no puede estar dos veces en un departamento (sin contar la papelera).
 * El código ya lo revisaba, pero dos subidas al mismo tiempo pasaban la revisión: ahora lo garantiza la BD.
 * Si ya hay repetidos, esta migración falla sin cambiar nada: primero hay que mandar los que sobran a la papelera.
 */
export class ArchivoUnicoPorDepartamento1796200000000 implements MigrationInterface {
  name = 'ArchivoUnicoPorDepartamento1796200000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(
      `CREATE UNIQUE INDEX uq_documentos_archivo ON documentos (departamento_id, sha256) WHERE eliminado_en IS NULL`,
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP INDEX IF EXISTS uq_documentos_archivo`);
  }
}
