import { MigrationInterface, QueryRunner, Table, TableColumn, TableForeignKey, TableIndex } from 'typeorm';

export class AddInventoryCustomerCashWorkflows1796196100000 implements MigrationInterface {
  name = 'AddInventoryCustomerCashWorkflows1796196100000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('inventory_counts'))) {
      await queryRunner.createTable(new Table({
        name: 'inventory_counts',
        columns: [
          { name: 'id', type: 'uuid', isPrimary: true, default: 'gen_random_uuid()' },
          { name: 'tenantId', type: 'uuid' },
          { name: 'branchId', type: 'uuid' },
          { name: 'status', type: 'varchar', length: '20', default: "'draft'" },
          { name: 'notes', type: 'text', isNullable: true },
          { name: 'createdBy', type: 'uuid', isNullable: true },
          { name: 'completedBy', type: 'uuid', isNullable: true },
          { name: 'completedAt', type: 'timestamp', isNullable: true },
          { name: 'createdAt', type: 'timestamp', default: 'now()' },
          { name: 'updatedAt', type: 'timestamp', default: 'now()' },
        ],
        indices: [{ name: 'idx_inventory_counts_tenant_branch', columnNames: ['tenantId', 'branchId'] }],
      }));
    }

    if (!(await queryRunner.hasTable('inventory_count_lines'))) {
      await queryRunner.createTable(new Table({
        name: 'inventory_count_lines',
        columns: [
          { name: 'id', type: 'uuid', isPrimary: true, default: 'gen_random_uuid()' },
          { name: 'countId', type: 'uuid' },
          { name: 'tenantId', type: 'uuid' },
          { name: 'branchId', type: 'uuid' },
          { name: 'productId', type: 'uuid' },
          { name: 'countedQuantity', type: 'int' },
          { name: 'systemQuantity', type: 'int', isNullable: true },
          { name: 'variance', type: 'int', isNullable: true },
          { name: 'countedBy', type: 'uuid', isNullable: true },
          { name: 'createdAt', type: 'timestamp', default: 'now()' },
          { name: 'updatedAt', type: 'timestamp', default: 'now()' },
        ],
        indices: [
          { name: 'idx_inventory_count_lines_count_product', columnNames: ['countId', 'productId'], isUnique: true },
          { name: 'idx_inventory_count_lines_tenant_branch', columnNames: ['tenantId', 'branchId'] },
        ],
        foreignKeys: [
          { columnNames: ['countId'], referencedTableName: 'inventory_counts', referencedColumnNames: ['id'], onDelete: 'CASCADE' },
          { columnNames: ['productId'], referencedTableName: 'products', referencedColumnNames: ['id'], onDelete: 'RESTRICT' },
        ],
      }));
    }

    if (!(await queryRunner.hasTable('customer_groups'))) {
      await queryRunner.createTable(new Table({
        name: 'customer_groups',
        columns: [
          { name: 'id', type: 'uuid', isPrimary: true, default: 'gen_random_uuid()' },
          { name: 'tenantId', type: 'uuid' },
          { name: 'name', type: 'varchar', length: '100' },
          { name: 'description', type: 'text', isNullable: true },
          { name: 'createdAt', type: 'timestamp', default: 'now()' },
          { name: 'updatedAt', type: 'timestamp', default: 'now()' },
        ],
        indices: [{ name: 'idx_customer_groups_tenant_name', columnNames: ['tenantId', 'name'], isUnique: true }],
      }));
    }
    const customers = await queryRunner.getTable('customers');
    if (customers && !customers.columns.some((column) => column.name === 'groupId')) {
      await queryRunner.addColumn('customers', new TableColumn({ name: 'groupId', type: 'uuid', isNullable: true }));
      await queryRunner.createForeignKey('customers', new TableForeignKey({
        name: 'fk_customers_group_id',
        columnNames: ['groupId'],
        referencedTableName: 'customer_groups',
        referencedColumnNames: ['id'],
        onDelete: 'SET NULL',
      }));
    }

    if (!(await queryRunner.hasTable('cash_movements'))) {
      await queryRunner.createTable(new Table({
        name: 'cash_movements',
        columns: [
          { name: 'id', type: 'uuid', isPrimary: true, default: 'gen_random_uuid()' },
          { name: 'tenantId', type: 'uuid' },
          { name: 'branchId', type: 'uuid' },
          { name: 'sessionId', type: 'uuid' },
          { name: 'type', type: 'varchar', length: '20' },
          { name: 'amount', type: 'decimal', precision: 12, scale: 2 },
          { name: 'reason', type: 'text' },
          { name: 'actorId', type: 'uuid' },
          { name: 'createdAt', type: 'timestamp', default: 'now()' },
        ],
        indices: [
          { name: 'idx_cash_movements_tenant_session', columnNames: ['tenantId', 'sessionId'] },
          { name: 'idx_cash_movements_branch', columnNames: ['branchId'] },
        ],
        foreignKeys: [
          { columnNames: ['sessionId'], referencedTableName: 'cash_sessions', referencedColumnNames: ['id'], onDelete: 'CASCADE' },
        ],
      }));
    }

    if (await queryRunner.hasTable('products')) {
      const products = await queryRunner.getTable('products');
      if (products && !products.indices.some((index) => index.name === 'idx_products_tenant_barcode_unique')) {
        const duplicates = await queryRunner.query(`
          SELECT "tenantId", barcode
          FROM products
          WHERE barcode IS NOT NULL
          GROUP BY "tenantId", barcode
          HAVING COUNT(*) > 1
          LIMIT 1
        `);
        if (duplicates.length) {
          throw new Error('Resolve duplicate product barcodes within each tenant before applying the inventory workflow migration.');
        }
        await queryRunner.createIndex('products', new TableIndex({
          name: 'idx_products_tenant_barcode_unique',
          columnNames: ['tenantId', 'barcode'],
          isUnique: true,
          where: '"barcode" IS NOT NULL',
        }));
      }
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('products')) {
      const products = await queryRunner.getTable('products');
      if (products?.indices.some((index) => index.name === 'idx_products_tenant_barcode_unique')) {
        await queryRunner.dropIndex('products', 'idx_products_tenant_barcode_unique');
      }
    }
    if (await queryRunner.hasTable('cash_movements')) await queryRunner.dropTable('cash_movements');
    if (await queryRunner.hasTable('inventory_count_lines')) await queryRunner.dropTable('inventory_count_lines');
    if (await queryRunner.hasTable('inventory_counts')) await queryRunner.dropTable('inventory_counts');
    if (await queryRunner.hasTable('customers')) {
      const customers = await queryRunner.getTable('customers');
      const foreignKey = customers?.foreignKeys.find((key) => key.name === 'fk_customers_group_id');
      if (foreignKey) await queryRunner.dropForeignKey('customers', foreignKey);
      if (customers?.columns.some((column) => column.name === 'groupId')) await queryRunner.dropColumn('customers', 'groupId');
    }
    if (await queryRunner.hasTable('customer_groups')) await queryRunner.dropTable('customer_groups');
  }
}
