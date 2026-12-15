import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { ConfigModule } from '@nestjs/config';
import { PlatformConfigModule } from '../../modules/platform-config/platform-config.module';
import { PaymentController } from './payment.controller';
import { PaymentService } from './payment.service';
import { PaystackAdapter } from './paystack.adapter';
import { MonnifyAdapter } from './monnify.adapter';
import { OrdersModule } from '../../modules/orders/orders.module';

@Module({
  imports: [ConfigModule, PlatformConfigModule, OrdersModule, CqrsModule],
  controllers: [PaymentController],
  providers: [PaymentService, PaystackAdapter, MonnifyAdapter],
  exports: [PaymentService],
})
export class PaymentModule {}