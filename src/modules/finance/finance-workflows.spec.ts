import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { FinanceService } from './finance.service';

const service = Object.create(FinanceService.prototype) as any;

test('journal posting accepts balanced cents and rejects an unbalanced draft', () => {
  const balanced = [
    { accountCode: '1000', accountName: 'Cash', debit: 12.35, credit: 0 },
    { accountCode: '4000', accountName: 'Sales', debit: 0, credit: 12.35 },
  ];
  assert.doesNotThrow(() => service.validateJournalLines(balanced, true));

  assert.throws(
    () => service.validateJournalLines([
      { accountCode: '1000', accountName: 'Cash', debit: 12.35, credit: 0 },
      { accountCode: '4000', accountName: 'Sales', debit: 0, credit: 12.34 },
    ], true),
    (error: any) => error.getStatus() === 400,
  );
});

test('journal lines cannot post with debit and credit on the same line', () => {
  assert.throws(
    () => service.validateJournalLines([
      { accountCode: '1000', accountName: 'Cash', debit: 10, credit: 10 },
      { accountCode: '4000', accountName: 'Sales', debit: 0, credit: 0 },
    ], false),
    (error: any) => error.getStatus() === 400,
  );
});
