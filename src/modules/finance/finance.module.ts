import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FinanceController } from './finance.controller';
import { FinanceService } from './finance.service';
import { Expense, Income } from './entities';
import { Sale } from '../pos/entities';

@Module({
  imports: [TypeOrmModule.forFeature([Expense, Income, Sale])],
  controllers: [FinanceController],
  providers: [FinanceService],
  exports: [FinanceService],
})
export class FinanceModule {}
