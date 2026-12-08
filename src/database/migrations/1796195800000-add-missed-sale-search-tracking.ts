import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

export class AddMissedSaleSearchTracking1796195800000 implements MigrationInterface {
  name = 'AddMissedSaleSearchTracking1796195800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable('missed_sales');
    if (!table) return;

    const columns = [
      new TableColumn({ name: 'searchTerm', type: 'varchar', length: '255', isNullable: true }),
      new TableColumn({ name: 'missType', type: 'varchar', length: '50', isNullable: true }),
      new TableColumn({ name: 'occurrenceCount', type: 'int', default: 1, isNullable: false }),
      new TableColumn({ name: 'lastSearchedAt', type: 'timestamp', isNullable: true }),
    ];
    for (const column of columns) {
      if (!table.columns.some((existing) => existing.name === column.name)) {
        await queryRunner.addColumn('missed_sales', column);
      }
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable('missed_sales');
    if (!table) return;
    for (const name of ['lastSearchedAt', 'occurrenceCount', 'missType', 'searchTerm']) {
      if (table.columns.some((column) => column.name === name)) {
        await queryRunner.dropColumn('missed_sales', name);
      }
    }
  }
}
