import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PlatformAdminController } from './platform-admin.controller';
import { PlatformAdminService } from './platform-admin.service';
import { SupportTicket } from './entities';
import { Tenant, AuditLog } from '../../tenant/entities/tenant.entity';
import { FinanceModule } from '../finance/finance.module';
import { PlatformConfigModule } from '../platform-config/platform-config.module';
import { User } from '../../auth/entities/user.entity';
import { ProductCategory } from '../../modules/product/entities/product-category.entity';
import { Product } from '../../modules/product/entities/product.entity';

@Module({
  imports: [TypeOrmModule.forFeature([SupportTicket, Tenant, User, ProductCategory, Product, AuditLog]), FinanceModule, PlatformConfigModule],
  controllers: [PlatformAdminController],
  providers: [PlatformAdminService],
  exports: [PlatformAdminService],
})
export class PlatformAdminModule {}
