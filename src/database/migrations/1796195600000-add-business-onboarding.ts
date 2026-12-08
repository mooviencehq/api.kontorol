import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

export class AddBusinessOnboarding1796195600000 implements MigrationInterface {
  name = 'AddBusinessOnboarding1796195600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable('tenants');
    if (!table || table.columns.some((column) => column.name === 'onboardingCompleted')) return;
    await queryRunner.addColumn(
      'tenants',
      new TableColumn({
        name: 'onboardingCompleted',
        type: 'boolean',
        isNullable: false,
        default: true,
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable('tenants');
    if (table?.columns.some((column) => column.name === 'onboardingCompleted')) {
      await queryRunner.dropColumn('tenants', 'onboardingCompleted');
    }
  }
}
