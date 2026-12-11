import { MigrationInterface, QueryRunner, TableColumn, TableIndex } from 'typeorm';

export class AddProductActiveStatus1796196500000 implements MigrationInterface {
  name = 'AddProductActiveStatus1796196500000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const products = await queryRunner.getTable('products');
    if (!products) throw new Error('The products table must exist before adding product activity status.');

    if (!products.columns.some((column) => column.name === 'isActive')) {
      await queryRunner.addColumn('products', new TableColumn({
        name: 'isActive',
        type: 'boolean',
        isNullable: false,
        default: true,
      }));
    }

    const refreshedProducts = await queryRunner.getTable('products');
    if (refreshedProducts && !refreshedProducts.indices.some((index) => index.name === 'idx_products_active')) {
      await queryRunner.createIndex('products', new TableIndex({
        name: 'idx_products_active',
        columnNames: ['isActive'],
      }));
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const products = await queryRunner.getTable('products');
    if (!products) return;

    if (products.indices.some((index) => index.name === 'idx_products_active')) {
      await queryRunner.dropIndex('products', 'idx_products_active');
    }

    const refreshedProducts = await queryRunner.getTable('products');
    if (refreshedProducts?.columns.some((column) => column.name === 'isActive')) {
      await queryRunner.dropColumn('products', 'isActive');
    }
  }
}
