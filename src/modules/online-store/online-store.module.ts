import { Module } from '@nestjs/common';
import { PlatformConfigModule } from '../platform-config/platform-config.module';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OnlineStoreController } from './online-store.controller';
import { OnlineStoreService } from './online-store.service';
import { OnlineStoreConfig, OnlineProduct } from './entities';
import { Product } from '../product/entities/product.entity';
import { Branch, Tenant } from '../../tenant/entities/tenant.entity';
import { OrdersModule } from '../orders/orders.module';
import { MissedSalesModule } from '../missed-sales/missed-sales.module';
import { PaymentModule } from '../../integrations/payment/payment.module';

@Module({
  imports: [TypeOrmModule.forFeature([OnlineStoreConfig, OnlineProduct, Product, Tenant, Branch]), OrdersModule, MissedSalesModule, PaymentModule, PlatformConfigModule],
  controllers: [OnlineStoreController],
  providers: [OnlineStoreService],
  exports: [OnlineStoreService],
})
export class OnlineStoreModule {}
