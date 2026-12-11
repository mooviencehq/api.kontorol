import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PlatformAdminController } from './platform-admin.controller';
import { PlatformAdminService } from './platform-admin.service';
import { SupportTicket } from './entities';
import { Tenant } from '../../tenant/entities/tenant.entity';
import { User } from '../../auth/entities/user.entity';
import { ProductCategory } from '../../modules/product/entities/product-category.entity';
import { Product } from '../../modules/product/entities/product.entity';

@Module({
  imports: [TypeOrmModule.forFeature([SupportTicket, Tenant, User, ProductCategory, Product])],
  controllers: [PlatformAdminController],
  providers: [PlatformAdminService],
  exports: [PlatformAdminService],
})
export class PlatformAdminModule {}
