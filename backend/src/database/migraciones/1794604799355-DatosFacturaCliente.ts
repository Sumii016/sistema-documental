import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * datos propios de las Facturas Cliente (las que emite la empresa):
 *  - codigo_cliente : se busca mucho -> indice de trigramas (búsqueda por partes)
 *  - vendedor       : quien realizo la venta
 *  - tipo_venta     : contado / credito -> filtro
 *  - orden_compra   : solo si la factura la trae -> tambien se busca
 * en los demas submodulos quedan en NULL, solo AGREGA columnas: ningun documento cambia
 */
export class DatosFacturaCliente1794604799355 implements MigrationInterface {
  name = 'DatosFacturaCliente1794604799355';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE documentos
        ADD COLUMN codigo_cliente varchar(30)  NULL,
        ADD COLUMN vendedor       varchar(100) NULL,
        ADD COLUMN tipo_venta     varchar(40)  NULL,
        ADD COLUMN orden_compra   varchar(50)  NULL
    `);
    // pg_trgm ya esta instalada (la usan los otros indices de busqueda)
    await q.query(
      `CREATE INDEX idx_documentos_codigo_cliente_trgm ON documentos USING gin (codigo_cliente gin_trgm_ops)`,
    );
    await q.query(
      `CREATE INDEX idx_documentos_orden_compra_trgm ON documentos USING gin (orden_compra gin_trgm_ops)`,
    );
    await q.query(`CREATE INDEX idx_documentos_tipo_venta ON documentos (tipo_venta) WHERE tipo_venta IS NOT NULL`);
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP INDEX IF EXISTS idx_documentos_tipo_venta`);
    await q.query(`DROP INDEX IF EXISTS idx_documentos_orden_compra_trgm`);
    await q.query(`DROP INDEX IF EXISTS idx_documentos_codigo_cliente_trgm`);
    await q.query(`
      ALTER TABLE documentos
        DROP COLUMN orden_compra,
        DROP COLUMN tipo_venta,
        DROP COLUMN vendedor,
        DROP COLUMN codigo_cliente
    `);
  }
}
