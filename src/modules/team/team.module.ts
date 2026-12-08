import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TeamController } from './team.controller';
import { TeamService } from './team.service';
import { User } from '../../auth/entities/user.entity';
import { Tenant, Branch } from '../../tenant/entities/tenant.entity';
import { EmailModule } from '../../integrations/email/email.module';
import { PermissionService } from '../../core/permissions/permission.service';
import { UserOutletAssignment } from './user-outlet-assignment.entity';

@Module({
  imports: [TypeOrmModule.forFeature([User, Tenant, Branch, UserOutletAssignment]), EmailModule],
  controllers: [TeamController],
  providers: [TeamService, PermissionService],
  exports: [TeamService],
})
export class TeamModule {}