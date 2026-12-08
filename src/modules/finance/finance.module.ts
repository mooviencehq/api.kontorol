import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FinanceController } from './finance.controller';
import { FinanceService } from './finance.service';
import {
  BankReconciliationAudit, BankStatement, BankTransaction, Expense, Income,
  JournalEntry, JournalEntryLine,
} from './entities';
import { Sale } from '../pos/entities';

@Module({
  imports: [TypeOrmModule.forFeature([
    Expense, Income, Sale, JournalEntry, JournalEntryLine, BankStatement,
    BankTransaction, BankReconciliationAudit,
  ])],
  controllers: [FinanceController],
  providers: [FinanceService],
  exports: [FinanceService],
})
export class FinanceModule {}
