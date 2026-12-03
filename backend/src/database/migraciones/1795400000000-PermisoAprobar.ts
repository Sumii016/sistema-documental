import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Nuevo permiso por departamento: "puede aprobar".
 * Igual que "puede subir" o "puede crear carpetas": lo da el jefe (o ADMIN) a un miembro.
 * Quien lo tiene revisa como el jefe: aprueba o rechaza documentos y permisos de edición,
 * lo que sube entra aprobado y edita directo con justificación.
 * Nadie lo tiene al aplicar la migración (DEFAULT false): nada cambia hasta que el jefe lo asigne.
 */
export class PermisoAprobar1795400000000 implements MigrationInterface {
  name = 'PermisoAprobar1795400000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE usuario_departamentos ADD COLUMN puede_aprobar boolean NOT NULL DEFAULT false`,
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE usuario_departamentos DROP COLUMN IF EXISTS puede_aprobar`);
  }
}