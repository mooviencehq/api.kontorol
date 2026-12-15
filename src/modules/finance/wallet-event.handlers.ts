import { Logger } from '@nestjs/common';
import { EventsHandler, IEventHandler } from '@nestjs/cqrs';
import { OnlineOrderPaidEvent, OrderStatusChangedEvent } from '../../common/events/payment.events';
import { WalletService } from './wallet.service';

const RELEASE_STATUSES = ['fulfilled', 'delivered', 'completed'];
const REVERSE_STATUSES = ['cancelled', 'refunded'];

@EventsHandler(OnlineOrderPaidEvent)
export class CreditWalletOnOrderPaid implements IEventHandler<OnlineOrderPaidEvent> {
  private readonly logger = new Logger(CreditWalletOnOrderPaid.name);
  constructor(private readonly wallet: WalletService) {}
  async handle(e: OnlineOrderPaidEvent) {
    await this.wallet.creditOnlineSale({
      tenantId: e.tenantId, orderId: e.orderId, orderNumber: e.orderNumber,
      amount: e.amount, reference: e.reference, provider: e.provider,
    }).catch((error) => this.logger.error(`Wallet credit for ${e.orderNumber} failed: ${error.message}`));
  }
}

@EventsHandler(OrderStatusChangedEvent)
export class SettleWalletOnOrderStatus implements IEventHandler<OrderStatusChangedEvent> {
  private readonly logger = new Logger(SettleWalletOnOrderStatus.name);
  constructor(private readonly wallet: WalletService) {}
  async handle(e: OrderStatusChangedEvent) {
    const status = String(e.status).toLowerCase();
    try {
      if (RELEASE_STATUSES.includes(status)) await this.wallet.releaseOrder(e.tenantId, e.orderId, `Order ${e.orderNumber} ${status}`);
      else if (REVERSE_STATUSES.includes(status)) await this.wallet.reverseOrder(e.tenantId, e.orderId, `Order ${e.orderNumber} ${status}`);
    } catch (error) {
      this.logger.error(`Wallet settlement for ${e.orderNumber} failed: ${(error as Error).message}`);
    }
  }
}

export const WalletEventHandlers = [CreditWalletOnOrderPaid, SettleWalletOnOrderStatus];
