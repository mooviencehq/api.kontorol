import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TenantController } from './tenant.controller';
import { TenantService } from './tenant.service';
import { Tenant, Branch, AuditLog, Notification } from './entities/tenant.entity';
import { TeamModule } from '../modules/team/team.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Tenant, Branch, AuditLog, Notification]),
    TeamModule,
  ],
  controllers: [TenantController],
  providers: [TenantService],
  exports: [TenantService],
})
export class TenantModule {}
