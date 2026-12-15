import { Module } from '@nestjs/common';
import { Product } from '../product/entities/product.entity';
import { Branch } from '../../tenant/entities/tenant.entity';
import { OrdersModule } from '../orders/orders.module';
import { PlatformConfigModule } from '../platform-config/platform-config.module';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MarketplaceController } from './marketplace.controller';
import { MarketplaceService } from './marketplace.service';
import { MarketplaceIntegration, MarketplaceOrder } from './entities';

@Module({
  imports: [TypeOrmModule.forFeature([MarketplaceIntegration, MarketplaceOrder, Product, Branch]), OrdersModule, PlatformConfigModule],
  controllers: [MarketplaceController],
  providers: [MarketplaceService],
  exports: [MarketplaceService],
})
export class MarketplaceModule {}
