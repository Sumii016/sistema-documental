import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Ajustes del sistema que cambia el ADMIN desde la pantalla (clave -> valor JSON).
 * Primero: "etiquetas_lectura", las etiquetas extra con las que se leen TODOS los documentos
 * (persona o empresa, número y fecha). Se empieza con algunas comunes; el ADMIN las cambia.
 */
export class EtiquetasLectura1795700000000 implements MigrationInterface {
  name = 'EtiquetasLectura1795700000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE ajustes (
        clave          varchar(50) PRIMARY KEY,
        valor          jsonb       NOT NULL,
        actualizado_en timestamptz NOT NULL DEFAULT now(),
        actualizado_por uuid       NULL REFERENCES usuarios(id)
      )`);
    await q.query(
      `INSERT INTO ajustes (clave, valor) VALUES ('etiquetas_lectura', $1::jsonb)`,
      [
        JSON.stringify({
          nombre: ['Entre las partes', 'Arrendador', 'Solicitante', 'A favor de'],
          numero: ['Expediente', 'Contrato No.', 'Folio'],
          fecha: ['Fecha de firma', 'Recibido el'],
        }),
      ],
    );
    // la aplicación lee y cambia ajustes, pero no los borra
    await q.query(`GRANT SELECT, INSERT, UPDATE ON ajustes TO docs_app`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE IF EXISTS ajustes`);
  }
}
