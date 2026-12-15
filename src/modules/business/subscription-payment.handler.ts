import { Logger } from '@nestjs/common';
import { EventsHandler, IEventHandler } from '@nestjs/cqrs';
import { PaymentSucceededEvent } from '../../common/events/payment.events';
import { BusinessService } from './business.service';

/** Applies a paid plan when the provider webhook confirms a subscription payment. */
@EventsHandler(PaymentSucceededEvent)
export class SubscriptionPaymentHandler implements IEventHandler<PaymentSucceededEvent> {
  private readonly logger = new Logger(SubscriptionPaymentHandler.name);
  constructor(private readonly business: BusinessService) {}

  async handle(event: PaymentSucceededEvent) {
    if (!event.reference.startsWith('SUB-')) return;
    try {
      await this.business.confirmPlanPayment(event.reference);
    } catch (error) {
      this.logger.error(`Could not apply plan payment ${event.reference}: ${(error as Error).message}`);
    }
  }
}
