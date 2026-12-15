import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CqrsModule } from '@nestjs/cqrs';
import { Notification, Tenant } from '../../tenant/entities/tenant.entity';
import { User } from '../../auth/entities/user.entity';
import { EmailModule } from '../../integrations/email/email.module';
import { NotificationsService } from './notifications.service';
import { NotificationsController } from './notifications.controller';
import { NotificationEventHandlers } from './notification-event.handlers';

/** Global so any module can inject NotificationsService without import cycles. */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([Notification, User, Tenant]), EmailModule, CqrsModule],
  controllers: [NotificationsController],
  providers: [NotificationsService, ...NotificationEventHandlers],
  exports: [NotificationsService],
})
export class NotificationsModule {}
