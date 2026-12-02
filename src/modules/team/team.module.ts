import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TeamController } from './team.controller';
import { TeamService } from './team.service';
import { User } from '../../auth/entities/user.entity';
import { EmailModule } from '../../integrations/email/email.module';
import { PermissionService } from '../../core/permissions/permission.service';

@Module({
  imports: [TypeOrmModule.forFeature([User]), EmailModule],
  controllers: [TeamController],
  providers: [TeamService, PermissionService],
  exports: [TeamService],
})
export class TeamModule {}