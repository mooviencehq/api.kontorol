import { MigrationInterface, QueryRunner, Table, TableIndex } from 'typeorm';

export class CreateVerificationCodes1796195350338
  implements MigrationInterface
{
  name = 'CreateVerificationCodes1796195350338';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.createTable(
      new Table({
        name: 'verification_codes',
        columns: [
          {
            name: 'id',
            type: 'uuid',
            isPrimary: true,
            default: 'gen_random_uuid()',
          },
          { name: 'email', type: 'varchar', length: '255' },
          { name: 'purpose', type: 'varchar', length: '50' },
          { name: 'code', type: 'varchar', length: '10' },
          { name: 'expiresAt', type: 'timestamp' },
          { name: 'consumedAt', type: 'timestamp', isNullable: true },
          {
            name: 'createdAt',
            type: 'timestamp',
            default: 'CURRENT_TIMESTAMP',
          },
        ],
        indices: [
          new TableIndex({
            name: 'idx_verification_code',
            columnNames: ['code'],
          }),
          new TableIndex({
            name: 'idx_verification_email_purpose',
            columnNames: ['email', 'purpose'],
          }),
        ],
      }),
      true,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable('verification_codes', true);
  }
}
