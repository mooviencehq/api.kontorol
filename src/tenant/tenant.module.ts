import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TenantController } from './tenant.controller';
import { TenantService } from './tenant.service';
import { Tenant, Branch, AuditLog, Notification } from './entities/tenant.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([Tenant, Branch, AuditLog, Notification]),
  ],
  controllers: [TenantController],
  providers: [TenantService],
  exports: [TenantService],
})
export class TenantModule {}
