import { MigrationInterface, QueryRunner, TableColumn, TableIndex } from 'typeorm';

export class AddOrderPosCheckoutLinks1796196400000 implements MigrationInterface {
  name = 'AddOrderPosCheckoutLinks1796196400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const sales = await queryRunner.getTable('sales');
    if (sales && !sales.columns.some((column) => column.name === 'orderId')) {
      await queryRunner.addColumn('sales', new TableColumn({ name: 'orderId', type: 'uuid', isNullable: true }));
    }
    const refreshedSales = await queryRunner.getTable('sales');
    if (refreshedSales && !refreshedSales.indices.some((index) => index.name === 'idx_sales_tenant_order_unique')) {
      await queryRunner.createIndex('sales', new TableIndex({
        name: 'idx_sales_tenant_order_unique',
        columnNames: ['tenantId', 'orderId'],
        isUnique: true,
        where: '"orderId" IS NOT NULL',
      }));
    }

    const income = await queryRunner.getTable('income');
    if (income && !income.columns.some((column) => column.name === 'orderId')) {
      await queryRunner.addColumn('income', new TableColumn({ name: 'orderId', type: 'uuid', isNullable: true }));
    }
    const refreshedIncome = await queryRunner.getTable('income');
    if (refreshedIncome && !refreshedIncome.indices.some((index) => index.name === 'idx_income_tenant_order_unique')) {
      await queryRunner.createIndex('income', new TableIndex({
        name: 'idx_income_tenant_order_unique',
        columnNames: ['tenantId', 'orderId'],
        isUnique: true,
        where: '"orderId" IS NOT NULL',
      }));
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const tableName of ['income', 'sales']) {
      const table = await queryRunner.getTable(tableName);
      if (!table) continue;
      const indexName = tableName === 'income' ? 'idx_income_tenant_order_unique' : 'idx_sales_tenant_order_unique';
      if (table.indices.some((index) => index.name === indexName)) {
        await queryRunner.dropIndex(tableName, indexName);
      }
      const refreshed = await queryRunner.getTable(tableName);
      if (refreshed?.columns.some((column) => column.name === 'orderId')) {
        await queryRunner.dropColumn(tableName, 'orderId');
      }
    }
  }
}
