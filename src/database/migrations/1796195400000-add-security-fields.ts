import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

export class AddSecurityFields1796195400000 implements MigrationInterface {
  name = 'AddSecurityFields1796195400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable('users');
    if (table && !table.columns.find((column) => column.name === 'mustChangePassword')) {
      await queryRunner.addColumn(
        'users',
        new TableColumn({
          name: 'mustChangePassword',
          type: 'boolean',
          default: false,
          isNullable: false,
        }),
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable('users');
    if (table && table.columns.find((column) => column.name === 'mustChangePassword')) {
      await queryRunner.dropColumn('users', 'mustChangePassword');
    }
  }
}
