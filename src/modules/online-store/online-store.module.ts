import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OnlineStoreController } from './online-store.controller';
import { OnlineStoreService } from './online-store.service';
import { OnlineStoreConfig, OnlineProduct } from './entities';
import { Product } from '../product/entities/product.entity';
import { Tenant } from '../../tenant/entities/tenant.entity';

@Module({
  imports: [TypeOrmModule.forFeature([OnlineStoreConfig, OnlineProduct, Product, Tenant])],
  controllers: [OnlineStoreController],
  providers: [OnlineStoreService],
  exports: [OnlineStoreService],
})
export class OnlineStoreModule {}
