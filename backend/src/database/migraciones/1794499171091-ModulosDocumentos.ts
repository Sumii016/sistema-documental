import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Módulos y submódulos.
 * - MÓDULO (tabla nueva "modulos"): un grupo, por ejemplo Facturas o Inventario.
 * - SUBMÓDULO = un tipo de documento (tabla "tipos_documento"), ahora con modulo_id.
 *   Los documentos siguen apuntando a su tipo: NINGÚN documento cambia.
 * Un tipo sin módulo (Contrato, Otro) aparece suelto en el menú.
 *
 * Datos que deja cargados:
 *   Facturas          -> Facturas Cliente (FAC, antes "Factura"), Facturas Proveedores (FPR)
 *   Pagos             -> Pagos a Proveedores (PPR)
 *   Inventario        -> Inventario Repuestos (INR), Inventario Motos (INM)
 *   Órdenes de compra -> Orden de compra (ORC)
 *   Se BORRA el tipo Acta (ACT): pedido explícito, y no tiene documentos.
 *   Si tuviera alguno, la llave foránea detiene la migración y no se cambia nada.
 */
export class ModulosDocumentos1794499171091 implements MigrationInterface {
  name = 'ModulosDocumentos1794499171091';

  public async up(q: QueryRunner): Promise<void> {
    // ---- 1. Tabla de módulos ----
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
    // sin repetir nombres, sin importar mayúsculas ("Pagos" y "pagos" son el mismo)
    await q.query(`CREATE UNIQUE INDEX ux_modulos_nombre ON modulos (lower(nombre))`);

    // ---- 2. Cada tipo de documento puede pertenecer a un módulo ----
    await q.query(`
      ALTER TABLE tipos_documento
        ADD COLUMN modulo_id integer NULL
        CONSTRAINT fk_tipos_documento_modulo REFERENCES modulos (id) ON DELETE RESTRICT
    `);
    await q.query(`CREATE INDEX idx_tipos_documento_modulo ON tipos_documento (modulo_id)`);

    // ---- 3. Permisos de la API: leer, crear y modificar. NUNCA borrar ----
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

    // ---- 5. Borrar Actas (sin documentos; si hubiera, la llave foránea lo impide) ----
    await q.query(`DELETE FROM tipos_documento WHERE codigo = 'ACT'`);
  }

  public async down(q: QueryRunner): Promise<void> {
    // Vuelve Actas (con otro id; no tenía documentos)
    await q.query(`INSERT INTO tipos_documento (codigo, nombre) VALUES ('ACT', 'Acta') ON CONFLICT (codigo) DO NOTHING`);
    // Los tipos nuevos se quitan. Si ya tienen documentos, la llave foránea detiene el down:
    // primero hay que reclasificar esos documentos.
    await q.query(`DELETE FROM tipos_documento WHERE codigo IN ('FPR', 'PPR', 'INR', 'INM')`);
    await q.query(`UPDATE tipos_documento SET nombre = 'Factura' WHERE codigo = 'FAC'`);

    await q.query(`DROP INDEX IF EXISTS idx_tipos_documento_modulo`);
    await q.query(`ALTER TABLE tipos_documento DROP COLUMN modulo_id`);
    await q.query(`DROP TABLE modulos`);
  }
}
