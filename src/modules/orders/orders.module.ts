import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { Order, OrderItem } from './entities';
import { OrderStatusEmailOutbox } from './order-status-email.entity';
import { OrderStatusEmailService } from './order-status-email.service';
import { Product } from '../product/entities/product.entity';
import { StockTransaction } from '../product/entities/stock-transaction.entity';
import { Customer } from '../customers/entities';
import { EmailModule } from '../../integrations/email/email.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Order, OrderItem, Product, StockTransaction, Customer, OrderStatusEmailOutbox]),
    EmailModule,
  ],
  controllers: [OrdersController],
  providers: [OrdersService, OrderStatusEmailService],
  exports: [OrdersService],
})
export class OrdersModule {}
