import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BusinessController } from './business.controller';
import { BusinessService } from './business.service';
import { BusinessCommandHandler } from './handlers/business.command.handler';
import { BusinessQueryHandler } from './handlers/business.query.handler';
import { BusinessProfile } from './entities/business-profile.entity';
import { Tenant, AuditLog, Branch } from '../../tenant/entities/tenant.entity';
import { User } from '../../auth/entities/user.entity';
import { CreateBusinessCommand } from './commands/create-business.command';
import { GetBusinessQuery } from './queries/get-business.query';
import { SubscriptionPayment } from './entities/subscription-payment.entity';
import { PaymentModule } from '../../integrations/payment/payment.module';
import { SubscriptionPaymentHandler } from './subscription-payment.handler';

@Module({
  imports: [
    CqrsModule,
    TypeOrmModule.forFeature([BusinessProfile, Tenant, AuditLog, User, Branch, SubscriptionPayment]),
    PaymentModule,
  ],
  controllers: [BusinessController],
  providers: [
    BusinessService,
    BusinessCommandHandler,
    BusinessQueryHandler,
    SubscriptionPaymentHandler,
  ],
  exports: [BusinessService],
})
export class BusinessModule {}
