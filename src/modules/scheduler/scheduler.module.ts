import { Module } from '@nestjs/common';
import { FinanceModule } from '../finance/finance.module';
import { ReportsModule } from '../reports/reports.module';
import { OrdersModule } from '../orders/orders.module';
import { SchedulerService } from './scheduler.service';

@Module({
  imports: [FinanceModule, ReportsModule, OrdersModule],
  providers: [SchedulerService],
  exports: [SchedulerService],
})
export class SchedulerModule {}
