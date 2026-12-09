import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Impresoras que escanean al SGD. Cada una deja sus PDF en su subcarpeta de la carpeta de red
 * (ESCANEOS_CARPETA\<subcarpeta>) y el SGD los guarda POR APROBAR en el departamento de esa impresora.
 */
export class FuentesEscaneo1795900000000 implements MigrationInterface {
  name = 'FuentesEscaneo1795900000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE fuentes_escaneo (
        id                 serial       PRIMARY KEY,
        nombre             varchar(100) NOT NULL,
        subcarpeta         varchar(60)  NOT NULL UNIQUE,
        departamento_id    uuid         NOT NULL REFERENCES departamentos(id),
        carpeta_id         uuid         NULL REFERENCES carpetas(id),
        activo             boolean      NOT NULL DEFAULT true,
        ultimo_recibido_en timestamptz  NULL,
        creado_en          timestamptz  NOT NULL DEFAULT now(),
        -- solo minúsculas, números, - y _: nunca "..", "\\" ni "/" (no se sale de la carpeta de escaneos)
        CONSTRAINT ck_fuentes_subcarpeta CHECK (subcarpeta ~ '^[a-z0-9][a-z0-9_-]{1,59}$')
      )`);
    await q.query(`GRANT SELECT, INSERT, UPDATE ON fuentes_escaneo TO docs_app`);
    await q.query(`GRANT USAGE, SELECT ON SEQUENCE fuentes_escaneo_id_seq TO docs_app`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE IF EXISTS fuentes_escaneo`);
  }
}