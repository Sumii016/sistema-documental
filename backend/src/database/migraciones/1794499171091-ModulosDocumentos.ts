import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Modulos y submodulos,
 * - MODULO (tabla nueva "modulos"): un grupo, por ejemplo Facturas o Inventario
 * - SUBMODULO = un tipo de documento (tabla "tipos_documento"), ahora con modulo_id
 *   Los documentos siguen apuntando a su tipo: NINGUN documento cambia
 * Un tipo sin modulo (Contrato, Otro) aparece suelto en el menu
 *
 * Datos que deja cargados:
 *   Facturas          -> Facturas Cliente (FAC, antes "Factura"), Facturas Proveedores (FPR)
 *   Pagos             -> Pagos a Proveedores (PPR)
 *   Inventario        -> Inventario Repuestos (INR), Inventario Motos (INM)
 *   ordenes de compra -> Orden de compra (ORC)
 *   se BORRA el tipo Acta (ACT): pedido explicito, y no tiene documentos
 *   si tuviera alguno, la llave foranea detiene la migracion y no se cambia nada
 */
export class ModulosDocumentos1794499171091 implements MigrationInterface {
  name = 'ModulosDocumentos1794499171091';

  public async up(q: QueryRunner): Promise<void> {
    // ---- 1. Tabla de modulos ----
    await q.query(`
      CREATE TABLE modulos (
        id        integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        nombre    varchar(100) NOT NULL,
        orden     smallint     NOT NULL DEFAULT 0,
        activo    boolean      NOT NULL DEFAULT true,
        creado_en timestamp    NOT NULL DEFAULT now(),
        CONSTRAINT ck_modulos_nombre CHECK (btrim(nombre) <> '')
      )
    `);
    // sin repetir nombres, sin importar mayusculas ("Pagos" y "pagos" son el mismo)
    await q.query(`CREATE UNIQUE INDEX ux_modulos_nombre ON modulos (lower(nombre))`);

    // ---- 2. Cada tipo de documento puede pertenecer a un modulo ----
    await q.query(`
      ALTER TABLE tipos_documento
        ADD COLUMN modulo_id integer NULL
        CONSTRAINT fk_tipos_documento_modulo REFERENCES modulos (id) ON DELETE RESTRICT
    `);
    await q.query(`CREATE INDEX idx_tipos_documento_modulo ON tipos_documento (modulo_id)`);

    // ---- 3. Permisos de la API: leer, crear y modificar, NUNCA borrar ----
    await q.query(`GRANT SELECT, INSERT, UPDATE ON modulos TO docs_app`);

    // ---- 4. Estructura inicial ----
    await q.query(`
      INSERT INTO modulos (nombre, orden) VALUES
        ('Facturas', 1), ('Pagos', 2), ('Inventario', 3), ('Órdenes de compra', 4)
    `);
    const modulo = (nombre: string) => `(SELECT id FROM modulos WHERE nombre = '${nombre}')`;

    await q.query(`
      UPDATE tipos_documento SET nombre = 'Facturas Cliente', modulo_id = ${modulo('Facturas')}
       WHERE codigo = 'FAC'
    `);
    await q.query(`UPDATE tipos_documento SET modulo_id = ${modulo('Órdenes de compra')} WHERE codigo = 'ORC'`);
    await q.query(`
      INSERT INTO tipos_documento (codigo, nombre, modulo_id) VALUES
        ('FPR', 'Facturas Proveedores', ${modulo('Facturas')}),
        ('PPR', 'Pagos a Proveedores',  ${modulo('Pagos')}),
        ('INR', 'Inventario Repuestos', ${modulo('Inventario')}),
        ('INM', 'Inventario Motos',     ${modulo('Inventario')})
    `);

    // ---- 5. Borrar Actas (sin documentos; si hubiera, la llave foranea lo impide) ----
    await q.query(`DELETE FROM tipos_documento WHERE codigo = 'ACT'`);
  }

  public async down(q: QueryRunner): Promise<void> {
    // vuelve Actas (con otro id; no tenia documentos)
    await q.query(`INSERT INTO tipos_documento (codigo, nombre) VALUES ('ACT', 'Acta') ON CONFLICT (codigo) DO NOTHING`);
    // los tipos nuevos se quitan, si ya tienen documentos, la llave foranea detiene el down:
    // primero hay que reclasificar esos documentos
    await q.query(`DELETE FROM tipos_documento WHERE codigo IN ('FPR', 'PPR', 'INR', 'INM')`);
    await q.query(`UPDATE tipos_documento SET nombre = 'Factura' WHERE codigo = 'FAC'`);

    await q.query(`DROP INDEX IF EXISTS idx_tipos_documento_modulo`);
    await q.query(`ALTER TABLE tipos_documento DROP COLUMN modulo_id`);
    await q.query(`DROP TABLE modulos`);
  }
}
