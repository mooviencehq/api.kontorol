import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FinanceController } from './finance.controller';
import { FinanceService } from './finance.service';
import {
  BankReconciliationAudit, BankStatement, BankTransaction, Expense, Income,
  JournalEntry, JournalEntryLine, WalletWithdrawal,
} from './entities';
import { Sale } from '../pos/entities';
import { Tenant } from '../../tenant/entities/tenant.entity';

@Module({
  imports: [TypeOrmModule.forFeature([
    Expense, Income, Sale, JournalEntry, JournalEntryLine, BankStatement,
    BankTransaction, BankReconciliationAudit, WalletWithdrawal, Tenant,
  ])],
  controllers: [FinanceController],
  providers: [FinanceService],
  exports: [FinanceService],
})
export class FinanceModule {}
