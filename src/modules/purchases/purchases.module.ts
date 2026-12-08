import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PurchasesController } from './purchases.controller';
import { PurchasesService } from './purchases.service';
import { PurchaseOrder, PurchaseItem } from './entities';
import { Product } from '../product/entities/product.entity';
import { StockTransaction } from '../product/entities/stock-transaction.entity';
import { Supplier } from '../suppliers/entities';
import { MissedSalesModule } from '../missed-sales/missed-sales.module';

@Module({
  imports: [TypeOrmModule.forFeature([PurchaseOrder, PurchaseItem, Product, StockTransaction, Supplier]), MissedSalesModule],
  controllers: [PurchasesController],
  providers: [PurchasesService],
  exports: [PurchasesService],
})
export class PurchasesModule {}
