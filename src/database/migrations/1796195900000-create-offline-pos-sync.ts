import { MigrationInterface, QueryRunner, Table, TableIndex } from 'typeorm';

export class CreateOfflinePosSync1796195900000 implements MigrationInterface {
  name = 'CreateOfflinePosSync1796195900000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('offline_pos_syncs')) return;

    await queryRunner.createTable(new Table({
      name: 'offline_pos_syncs',
      columns: [
        { name: 'id', type: 'uuid', isPrimary: true },
        { name: 'tenantId', type: 'uuid' },
        { name: 'idempotencyKey', type: 'varchar', length: '100' },
        { name: 'payloadHash', type: 'varchar', length: '64' },
        { name: 'saleId', type: 'uuid' },
        { name: 'response', type: 'jsonb' },
        { name: 'createdAt', type: 'timestamp', default: 'now()' },
      ],
    }));
    await queryRunner.createIndex('offline_pos_syncs', new TableIndex({
      name: 'uq_offline_pos_sync_tenant_key',
      columnNames: ['tenantId', 'idempotencyKey'],
      isUnique: true,
    }));
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('offline_pos_syncs')) {
      await queryRunner.dropTable('offline_pos_syncs');
    }
  }
}
