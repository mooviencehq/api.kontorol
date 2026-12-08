import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

export class AddOnlineStoreFulfilment1796195700000 implements MigrationInterface {
  name = 'AddOnlineStoreFulfilment1796195700000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const configTable = await queryRunner.getTable('online_store_configs');
    if (configTable && !configTable.columns.some((column) => column.name === 'fulfilmentBranchId')) {
      await queryRunner.addColumn(
        'online_store_configs',
        new TableColumn({ name: 'fulfilmentBranchId', type: 'uuid', isNullable: true }),
      );
    }

    const ordersTable = await queryRunner.getTable('orders');
    if (ordersTable && !ordersTable.columns.some((column) => column.name === 'deliveryFee')) {
      await queryRunner.addColumn(
        'orders',
        new TableColumn({ name: 'deliveryFee', type: 'decimal', precision: 12, scale: 2, default: 0, isNullable: true }),
      );
    }
    if (ordersTable && !ordersTable.columns.some((column) => column.name === 'paymentReference')) {
      await queryRunner.addColumn(
        'orders',
        new TableColumn({ name: 'paymentReference', type: 'varchar', length: '255', isNullable: true }),
      );
    }
    if (ordersTable && !ordersTable.columns.some((column) => column.name === 'currency')) {
      await queryRunner.addColumn(
        'orders',
        new TableColumn({ name: 'currency', type: 'varchar', length: '10', isNullable: true }),
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const configTable = await queryRunner.getTable('online_store_configs');
    if (configTable?.columns.some((column) => column.name === 'fulfilmentBranchId')) {
      await queryRunner.dropColumn('online_store_configs', 'fulfilmentBranchId');
    }

    const ordersTable = await queryRunner.getTable('orders');
    if (ordersTable?.columns.some((column) => column.name === 'currency')) {
      await queryRunner.dropColumn('orders', 'currency');
    }
    if (ordersTable?.columns.some((column) => column.name === 'paymentReference')) {
      await queryRunner.dropColumn('orders', 'paymentReference');
    }
    if (ordersTable?.columns.some((column) => column.name === 'deliveryFee')) {
      await queryRunner.dropColumn('orders', 'deliveryFee');
    }
  }
}
