import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';
import { ReportSnapshot } from './entities';
import { Product } from '../product/entities/product.entity';
import { Sale, SaleItem } from '../pos/entities';
import { Expense } from '../finance/entities';

@Module({
  imports: [TypeOrmModule.forFeature([ReportSnapshot, Product, Sale, SaleItem, Expense])],
  controllers: [ReportsController],
  providers: [ReportsService],
  exports: [ReportsService],
})
export class ReportsModule {}
