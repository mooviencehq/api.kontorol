import {
  MigrationInterface,
  QueryRunner,
  Table,
  TableColumn,
  TableForeignKey,
  TableIndex,
} from 'typeorm';

export class AddTeamOutletPermissions1796196300000 implements MigrationInterface {
  name = 'AddTeamOutletPermissions1796196300000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const users = await queryRunner.getTable('users');
    if (users && !users.columns.some((column) => column.name === 'permissionOverrides')) {
      await queryRunner.addColumn(
        'users',
        new TableColumn({ name: 'permissionOverrides', type: 'text', isNullable: true }),
      );
    }

    if (!(await queryRunner.hasTable('team_user_outlets'))) {
      await queryRunner.createTable(
        new Table({
          name: 'team_user_outlets',
          columns: [
            { name: 'id', type: 'uuid', isPrimary: true, default: 'gen_random_uuid()' },
            { name: 'tenantId', type: 'uuid' },
            { name: 'userId', type: 'uuid' },
            { name: 'branchId', type: 'uuid' },
          ],
          indices: [
            new TableIndex({
              name: 'uq_team_user_outlet',
              columnNames: ['tenantId', 'userId', 'branchId'],
              isUnique: true,
            }),
            new TableIndex({ name: 'idx_team_user_outlets_user', columnNames: ['tenantId', 'userId'] }),
            new TableIndex({ name: 'idx_team_user_outlets_branch', columnNames: ['tenantId', 'branchId'] }),
          ],
          foreignKeys: [
            new TableForeignKey({
              name: 'fk_team_user_outlets_tenant',
              columnNames: ['tenantId'],
              referencedTableName: 'tenants',
              referencedColumnNames: ['id'],
              onDelete: 'CASCADE',
            }),
            new TableForeignKey({
              name: 'fk_team_user_outlets_user',
              columnNames: ['userId'],
              referencedTableName: 'users',
              referencedColumnNames: ['id'],
              onDelete: 'CASCADE',
            }),
            new TableForeignKey({
              name: 'fk_team_user_outlets_branch',
              columnNames: ['branchId'],
              referencedTableName: 'branches',
              referencedColumnNames: ['id'],
              onDelete: 'CASCADE',
            }),
          ],
        }),
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('team_user_outlets')) {
      await queryRunner.dropTable('team_user_outlets');
    }

    const users = await queryRunner.getTable('users');
    if (users?.columns.some((column) => column.name === 'permissionOverrides')) {
      await queryRunner.dropColumn('users', 'permissionOverrides');
    }
  }
}
