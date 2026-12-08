import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Branch, Tenant } from '../../tenant/entities/tenant.entity';
import { Product } from '../product/entities/product.entity';
import { StockTransaction } from '../product/entities/stock-transaction.entity';
import { Sale, SaleItem } from '../pos/entities';
import { OfflinePosController } from './offline-pos.controller';
import { OfflinePosSync } from './offline-pos-sync.entity';
import { OfflinePosService } from './offline-pos.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Branch,
      Tenant,
      Product,
      Sale,
      SaleItem,
      StockTransaction,
      OfflinePosSync,
    ]),
  ],
  controllers: [OfflinePosController],
  providers: [OfflinePosService],
})
export class OfflinePosModule {}
