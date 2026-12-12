import { MigrationInterface, QueryRunner, Table, TableIndex } from 'typeorm';

export class CreateWalletWithdrawals1796196600000 implements MigrationInterface {
  name = 'CreateWalletWithdrawals1796196600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable('wallet_withdrawals');
    if (table) return;
    await queryRunner.createTable(new Table({
      name: 'wallet_withdrawals',
      columns: [
        { name: 'id', type: 'uuid', isPrimary: true },
        { name: 'tenantId', type: 'uuid' },
        { name: 'requestedBy', type: 'uuid', isNullable: true },
        { name: 'amount', type: 'decimal', precision: 12, scale: 2 },
        { name: 'bankName', type: 'varchar', length: '255' },
        { name: 'accountName', type: 'varchar', length: '255' },
        { name: 'accountNumber', type: 'varchar', length: '100' },
        { name: 'status', type: 'varchar', length: '20', default: "'pending'" },
        { name: 'note', type: 'text', isNullable: true },
        { name: 'processedBy', type: 'uuid', isNullable: true },
        { name: 'processedAt', type: 'timestamp', isNullable: true },
        { name: 'createdAt', type: 'timestamp', default: 'now()' },
        { name: 'updatedAt', type: 'timestamp', default: 'now()' },
      ],
      foreignKeys: [
        { columnNames: ['tenantId'], referencedTableName: 'tenants', referencedColumnNames: ['id'], onDelete: 'CASCADE' },
      ],
    }), true);
    await queryRunner.createIndex('wallet_withdrawals', new TableIndex({
      name: 'idx_wallet_withdrawals_tenant',
      columnNames: ['tenantId'],
    }));
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable('wallet_withdrawals', true);
  }
}
