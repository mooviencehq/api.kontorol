import { Module } from '@nestjs/common';
import { MissedSalesController } from './missed-sales.controller';
import { MissedSalesService } from './missed-sales.service';

@Module({
  controllers: [MissedSalesController],
  providers: [MissedSalesService],
  exports: [MissedSalesService],
})
export class MissedSalesModule {}
