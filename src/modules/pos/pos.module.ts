import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PosController } from './pos.controller';
import { PosService } from './pos.service';
import { PaymentModule } from '../../integrations/payment/payment.module';
import { Sale, SaleItem } from './entities';
import { Product } from '../product/entities/product.entity';
import { StockTransaction } from '../product/entities/stock-transaction.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Sale, SaleItem, Product, StockTransaction]), PaymentModule],
  controllers: [PosController],
  providers: [PosService],
  exports: [PosService],
})
export class PosModule {}
