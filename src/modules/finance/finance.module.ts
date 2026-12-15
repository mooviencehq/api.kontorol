import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CqrsModule } from '@nestjs/cqrs';
import { FinanceController } from './finance.controller';
import { FinanceService } from './finance.service';
import { WalletService } from './wallet.service';
import { WalletEventHandlers } from './wallet-event.handlers';
import {
  BankReconciliationAudit, BankStatement, BankTransaction, Expense, Income,
  JournalEntry, JournalEntryLine, WalletEntry, WalletWithdrawal,
} from './entities';
import { Sale } from '../pos/entities';
import { Tenant } from '../../tenant/entities/tenant.entity';
import { PlatformConfigModule } from '../platform-config/platform-config.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Expense, Income, Sale, JournalEntry, JournalEntryLine, BankStatement,
      BankTransaction, BankReconciliationAudit, WalletWithdrawal, WalletEntry, Tenant,
    ]),
    CqrsModule,
    PlatformConfigModule,
  ],
  controllers: [FinanceController],
  providers: [FinanceService, WalletService, ...WalletEventHandlers],
  exports: [FinanceService, WalletService],
})
export class FinanceModule {}
