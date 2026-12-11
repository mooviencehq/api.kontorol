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
    if (configTable && !configTable.columns.some((column) => column.name === 'coverImageUrl')) {
      await queryRunner.addColumn('online_store_configs', new TableColumn({ name: 'coverImageUrl', type: 'text', isNullable: true }));
    }
    if (configTable && !configTable.columns.some((column) => column.name === 'accentColor')) {
      await queryRunner.addColumn('online_store_configs', new TableColumn({ name: 'accentColor', type: 'varchar', length: '32', isNullable: true }));
    }
    if (configTable && !configTable.columns.some((column) => column.name === 'fontFamily')) {
      await queryRunner.addColumn('online_store_configs', new TableColumn({ name: 'fontFamily', type: 'varchar', length: '64', isNullable: true }));
    }
    if (configTable && !configTable.columns.some((column) => column.name === 'cms')) {
      await queryRunner.addColumn('online_store_configs', new TableColumn({ name: 'cms', type: 'json', isNullable: true }));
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
    if (configTable?.columns.some((column) => column.name === 'cms')) {
      await queryRunner.dropColumn('online_store_configs', 'cms');
    }
    if (configTable?.columns.some((column) => column.name === 'fontFamily')) {
      await queryRunner.dropColumn('online_store_configs', 'fontFamily');
    }
    if (configTable?.columns.some((column) => column.name === 'accentColor')) {
      await queryRunner.dropColumn('online_store_configs', 'accentColor');
    }
    if (configTable?.columns.some((column) => column.name === 'coverImageUrl')) {
      await queryRunner.dropColumn('online_store_configs', 'coverImageUrl');
    }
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
