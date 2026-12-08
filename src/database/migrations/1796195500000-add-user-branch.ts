import { MigrationInterface, QueryRunner, TableColumn, TableForeignKey, TableIndex } from 'typeorm';

/**
 * Assigns team members to an outlet. Null means access to every outlet
 * (business owners and managers), which is the existing behaviour.
 */
export class AddUserBranch1796195500000 implements MigrationInterface {
  name = 'AddUserBranch1796195500000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable('users');
    if (!table) return;

    if (!table.columns.find((column) => column.name === 'branchId')) {
      await queryRunner.addColumn(
        'users',
        new TableColumn({ name: 'branchId', type: 'uuid', isNullable: true }),
      );
    }

    if (!table.indices.find((index) => index.name === 'idx_users_branch')) {
      await queryRunner.createIndex(
        'users',
        new TableIndex({ name: 'idx_users_branch', columnNames: ['branchId'] }),
      );
    }

    if (!table.foreignKeys.find((fk) => fk.name === 'fk_users_branch')) {
      await queryRunner.createForeignKey(
        'users',
        new TableForeignKey({
          name: 'fk_users_branch',
          columnNames: ['branchId'],
          referencedTableName: 'branches',
          referencedColumnNames: ['id'],
          onDelete: 'SET NULL',
        }),
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable('users');
    if (!table) return;

    const foreignKey = table.foreignKeys.find((fk) => fk.name === 'fk_users_branch');
    if (foreignKey) await queryRunner.dropForeignKey('users', foreignKey);

    const index = table.indices.find((item) => item.name === 'idx_users_branch');
    if (index) await queryRunner.dropIndex('users', index);

    if (table.columns.find((column) => column.name === 'branchId')) {
      await queryRunner.dropColumn('users', 'branchId');
    }
  }
}
