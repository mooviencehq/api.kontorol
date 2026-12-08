import { MigrationInterface, QueryRunner, Table } from 'typeorm';

export class CreateOrderStatusEmailOutbox1796196000000 implements MigrationInterface {
  name = 'CreateOrderStatusEmailOutbox1796196000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('order_status_email_outbox')) return;

    await queryRunner.createTable(
      new Table({
        name: 'order_status_email_outbox',
        columns: [
          { name: 'id', type: 'uuid', isPrimary: true, default: 'gen_random_uuid()' },
          { name: 'orderId', type: 'uuid' },
          { name: 'tenantId', type: 'uuid', isNullable: true },
          { name: 'orderStatus', type: 'varchar', length: '32' },
          { name: 'recipientEmail', type: 'varchar', length: '255', isNullable: true },
          { name: 'deliveryStatus', type: 'varchar', length: '32', default: "'pending'" },
          { name: 'provider', type: 'varchar', length: '64', isNullable: true },
          { name: 'providerMessageId', type: 'varchar', length: '255', isNullable: true },
          { name: 'lastError', type: 'text', isNullable: true },
          { name: 'attemptCount', type: 'int', default: 0 },
          { name: 'lastAttemptAt', type: 'timestamp', isNullable: true },
          { name: 'deliveredAt', type: 'timestamp', isNullable: true },
          { name: 'createdAt', type: 'timestamp', default: 'CURRENT_TIMESTAMP' },
          { name: 'updatedAt', type: 'timestamp', default: 'CURRENT_TIMESTAMP' },
        ],
        indices: [
          {
            name: 'uq_order_status_email_outbox_order_status',
            columnNames: ['orderId', 'orderStatus'],
            isUnique: true,
          },
          {
            name: 'idx_order_status_email_outbox_tenant_state',
            columnNames: ['tenantId', 'deliveryStatus'],
          },
        ],
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('order_status_email_outbox')) {
      await queryRunner.dropTable('order_status_email_outbox');
    }
  }
}
