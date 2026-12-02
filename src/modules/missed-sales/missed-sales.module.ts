import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MissedSalesController } from './missed-sales.controller';
import { MissedSalesService } from './missed-sales.service';
import { MissedSale } from './entities';
import { Product } from '../product/entities/product.entity';
import { StockTransaction } from '../product/entities/stock-transaction.entity';
import { Order } from '../orders/entities';

@Module({
  imports: [TypeOrmModule.forFeature([MissedSale, Product, StockTransaction, Order])],
  controllers: [MissedSalesController],
  providers: [MissedSalesService],
  exports: [MissedSalesService],
})
export class MissedSalesModule {}
