import { MigrationInterface, QueryRunner, Table, TableCheck, TableForeignKey, TableIndex } from 'typeorm';

export class AddFinanceReportWorkflows1796196200000 implements MigrationInterface {
  name = 'AddFinanceReportWorkflows1796196200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.createTable(new Table({
      name: 'journal_entries',
      columns: [
        { name: 'id', type: 'uuid', isPrimary: true, default: 'gen_random_uuid()' },
        { name: 'tenantId', type: 'uuid' },
        { name: 'branchId', type: 'uuid', isNullable: true },
        { name: 'entryDate', type: 'timestamp' },
        { name: 'reference', type: 'varchar', length: '100', isNullable: true },
        { name: 'memo', type: 'text', isNullable: true },
        { name: 'status', type: 'varchar', length: '20', default: "'draft'" },
        { name: 'createdBy', type: 'uuid', isNullable: true },
        { name: 'postedBy', type: 'uuid', isNullable: true },
        { name: 'postedAt', type: 'timestamp', isNullable: true },
        { name: 'createdAt', type: 'timestamp', default: 'CURRENT_TIMESTAMP' },
        { name: 'updatedAt', type: 'timestamp', default: 'CURRENT_TIMESTAMP' },
      ],
      indices: [
        new TableIndex({ name: 'idx_journal_entries_tenant_date', columnNames: ['tenantId', 'entryDate'] }),
        new TableIndex({ name: 'idx_journal_entries_tenant_status', columnNames: ['tenantId', 'status'] }),
      ],
    }), true);

    await queryRunner.createTable(new Table({
      name: 'journal_entry_lines',
      columns: [
        { name: 'id', type: 'uuid', isPrimary: true, default: 'gen_random_uuid()' },
        { name: 'tenantId', type: 'uuid' },
        { name: 'entryId', type: 'uuid' },
        { name: 'accountCode', type: 'varchar', length: '100' },
        { name: 'accountName', type: 'varchar', length: '255' },
        { name: 'memo', type: 'text', isNullable: true },
        { name: 'debit', type: 'numeric', precision: 12, scale: 2, default: 0 },
        { name: 'credit', type: 'numeric', precision: 12, scale: 2, default: 0 },
        { name: 'createdAt', type: 'timestamp', default: 'CURRENT_TIMESTAMP' },
      ],
      checks: [new TableCheck({
        name: 'chk_journal_line_one_sided_amount',
        expression: '"debit" >= 0 AND "credit" >= 0 AND (("debit" > 0 AND "credit" = 0) OR ("credit" > 0 AND "debit" = 0))',
      })],
      indices: [new TableIndex({ name: 'idx_journal_lines_tenant_entry', columnNames: ['tenantId', 'entryId'] })],
      foreignKeys: [new TableForeignKey({
        columnNames: ['entryId'],
        referencedTableName: 'journal_entries',
        referencedColumnNames: ['id'],
        onDelete: 'CASCADE',
      })],
    }), true);

    await queryRunner.createTable(new Table({
      name: 'bank_statements',
      columns: [
        { name: 'id', type: 'uuid', isPrimary: true, default: 'gen_random_uuid()' },
        { name: 'tenantId', type: 'uuid' },
        { name: 'branchId', type: 'uuid', isNullable: true },
        { name: 'bankName', type: 'varchar', length: '255' },
        { name: 'accountName', type: 'varchar', length: '255' },
        { name: 'statementReference', type: 'varchar', length: '100', isNullable: true },
        { name: 'periodStart', type: 'date' },
        { name: 'periodEnd', type: 'date' },
        { name: 'openingBalance', type: 'numeric', precision: 12, scale: 2 },
        { name: 'closingBalance', type: 'numeric', precision: 12, scale: 2 },
        { name: 'createdBy', type: 'uuid', isNullable: true },
        { name: 'createdAt', type: 'timestamp', default: 'CURRENT_TIMESTAMP' },
        { name: 'updatedAt', type: 'timestamp', default: 'CURRENT_TIMESTAMP' },
      ],
      indices: [new TableIndex({ name: 'idx_bank_statements_tenant_period', columnNames: ['tenantId', 'periodStart', 'periodEnd'] })],
      checks: [new TableCheck({ name: 'chk_bank_statement_period', expression: '"periodStart" <= "periodEnd"' })],
    }), true);

    await queryRunner.createTable(new Table({
      name: 'bank_transactions',
      columns: [
        { name: 'id', type: 'uuid', isPrimary: true, default: 'gen_random_uuid()' },
        { name: 'tenantId', type: 'uuid' },
        { name: 'statementId', type: 'uuid' },
        { name: 'branchId', type: 'uuid', isNullable: true },
        { name: 'transactionDate', type: 'timestamp' },
        { name: 'description', type: 'text' },
        { name: 'amount', type: 'numeric', precision: 12, scale: 2 },
        { name: 'direction', type: 'varchar', length: '10' },
        { name: 'reconciliationStatus', type: 'varchar', length: '20', default: "'unmatched'" },
        { name: 'matchedRecordType', type: 'varchar', length: '20', isNullable: true },
        { name: 'matchedRecordId', type: 'uuid', isNullable: true },
        { name: 'matchedAt', type: 'timestamp', isNullable: true },
        { name: 'matchedBy', type: 'uuid', isNullable: true },
        { name: 'matchNote', type: 'text', isNullable: true },
        { name: 'externalReference', type: 'varchar', length: '255', isNullable: true },
        { name: 'createdAt', type: 'timestamp', default: 'CURRENT_TIMESTAMP' },
        { name: 'updatedAt', type: 'timestamp', default: 'CURRENT_TIMESTAMP' },
      ],
      checks: [
        new TableCheck({ name: 'chk_bank_transaction_amount', expression: '"amount" > 0' }),
        new TableCheck({ name: 'chk_bank_transaction_direction', expression: '"direction" IN (\'debit\', \'credit\')' }),
        new TableCheck({ name: 'chk_bank_transaction_status', expression: '"reconciliationStatus" IN (\'matched\', \'unmatched\')' }),
      ],
      indices: [
        new TableIndex({ name: 'idx_bank_transactions_tenant_statement', columnNames: ['tenantId', 'statementId', 'transactionDate'] }),
        new TableIndex({ name: 'idx_bank_transactions_tenant_match', columnNames: ['tenantId', 'reconciliationStatus'] }),
      ],
      foreignKeys: [new TableForeignKey({
        columnNames: ['statementId'],
        referencedTableName: 'bank_statements',
        referencedColumnNames: ['id'],
        onDelete: 'CASCADE',
      })],
    }), true);

    await queryRunner.createTable(new Table({
      name: 'bank_reconciliation_audits',
      columns: [
        { name: 'id', type: 'uuid', isPrimary: true, default: 'gen_random_uuid()' },
        { name: 'tenantId', type: 'uuid' },
        { name: 'transactionId', type: 'uuid' },
        { name: 'fromStatus', type: 'varchar', length: '20' },
        { name: 'toStatus', type: 'varchar', length: '20' },
        { name: 'matchedRecordType', type: 'varchar', length: '20', isNullable: true },
        { name: 'matchedRecordId', type: 'uuid', isNullable: true },
        { name: 'note', type: 'text', isNullable: true },
        { name: 'changedBy', type: 'uuid', isNullable: true },
        { name: 'createdAt', type: 'timestamp', default: 'CURRENT_TIMESTAMP' },
      ],
      indices: [new TableIndex({ name: 'idx_reconciliation_audits_tenant_tx', columnNames: ['tenantId', 'transactionId', 'createdAt'] })],
      foreignKeys: [new TableForeignKey({
        columnNames: ['transactionId'],
        referencedTableName: 'bank_transactions',
        referencedColumnNames: ['id'],
        onDelete: 'CASCADE',
      })],
    }), true);

    await queryRunner.createTable(new Table({
      name: 'report_schedules',
      columns: [
        { name: 'id', type: 'uuid', isPrimary: true, default: 'gen_random_uuid()' },
        { name: 'tenantId', type: 'uuid' },
        { name: 'branchId', type: 'uuid', isNullable: true },
        { name: 'name', type: 'varchar', length: '255' },
        { name: 'reportType', type: 'varchar', length: '50' },
        { name: 'recipients', type: 'json' },
        { name: 'recurrence', type: 'varchar', length: '20' },
        { name: 'timezone', type: 'varchar', length: '100' },
        { name: 'localTime', type: 'varchar', length: '5' },
        { name: 'dayOfWeek', type: 'int', isNullable: true },
        { name: 'dayOfMonth', type: 'int', isNullable: true },
        { name: 'params', type: 'json', isNullable: true },
        { name: 'status', type: 'varchar', length: '20', default: "'configured'" },
        { name: 'deliveryStatus', type: 'varchar', length: '20', default: "'unavailable'" },
        { name: 'lastDeliveryAt', type: 'timestamp', isNullable: true },
        { name: 'lastDeliveryMessage', type: 'text', isNullable: true },
        { name: 'createdBy', type: 'uuid', isNullable: true },
        { name: 'createdAt', type: 'timestamp', default: 'CURRENT_TIMESTAMP' },
        { name: 'updatedAt', type: 'timestamp', default: 'CURRENT_TIMESTAMP' },
      ],
      indices: [
        new TableIndex({ name: 'idx_report_schedules_tenant_status', columnNames: ['tenantId', 'status'] }),
        new TableIndex({ name: 'idx_report_schedules_tenant_type', columnNames: ['tenantId', 'reportType'] }),
      ],
    }), true);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable('report_schedules', true);
    await queryRunner.dropTable('bank_reconciliation_audits', true);
    await queryRunner.dropTable('bank_transactions', true);
    await queryRunner.dropTable('bank_statements', true);
    await queryRunner.dropTable('journal_entry_lines', true);
    await queryRunner.dropTable('journal_entries', true);
  }
}
