import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Conexión con SAP (adjuntos de facturas de proveedor).
 *  - sap_importados: cada adjunto que ya se trajo (No. SAP + nombre): así nunca se importa dos veces
 *  - ajustes 'sap': a qué departamento/carpeta/tipo van y desde qué No. SAP sigue la revisión automática
 * La dirección de SAP NO va aquí: va en la configuración del servidor (SAP_URL).
 */
export class IntegracionSap1796000000000 implements MigrationInterface {
  name = 'IntegracionSap1796000000000';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE sap_importados (
        doc_num      integer      NOT NULL,
        archivo      varchar(255) NOT NULL,
        estado       varchar(12)  NOT NULL,
        documento_id uuid         NULL REFERENCES documentos(id),
        importado_en timestamptz  NOT NULL DEFAULT now(),
        PRIMARY KEY (doc_num, archivo),
        CONSTRAINT ck_sap_estado CHECK (estado IN ('IMPORTADO', 'REPETIDO', 'RECHAZADO'))
      )`);
    await q.query(`CREATE INDEX idx_sap_importados_fecha ON sap_importados (importado_en DESC)`);
    // la aplicación anota lo que trae, pero no borra ni cambia el historial
    await q.query(`GRANT SELECT, INSERT ON sap_importados TO docs_app`);

    await q.query(
      `INSERT INTO ajustes (clave, valor) VALUES ('sap', $1::jsonb) ON CONFLICT (clave) DO NOTHING`,
      [JSON.stringify({ activo: false, departamentoId: null, carpetaId: null, tipo: 'FPR', siguienteDocNum: null })],
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DELETE FROM ajustes WHERE clave = 'sap'`);
    await q.query(`DROP TABLE IF EXISTS sap_importados`);
  }
}