import { Module } from '@nestjs/common';
import { EmailModule } from '../../integrations/email/email.module';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';
import { ReportSchedule, ReportSnapshot } from './entities';
import { Product } from '../product/entities/product.entity';
import { Sale, SaleItem } from '../pos/entities';
import { Expense, Income } from '../finance/entities';

@Module({
  imports: [TypeOrmModule.forFeature([ReportSnapshot, ReportSchedule, Product, Sale, SaleItem, Expense, Income]), EmailModule],
  controllers: [ReportsController],
  providers: [ReportsService],
  exports: [ReportsService],
})
export class ReportsModule {}
