import { EventsHandler, IEventHandler } from '@nestjs/cqrs';
import { OnlineOrderPaidEvent, OrderPlacedEvent } from '../../common/events/payment.events';
import { NotificationsService } from './notifications.service';

const naira = (value: number) => `₦${Number(value || 0).toLocaleString('en-NG', { maximumFractionDigits: 2 })}`;

@EventsHandler(OrderPlacedEvent)
export class OrderPlacedNotifier implements IEventHandler<OrderPlacedEvent> {
  constructor(private readonly notifications: NotificationsService) {}
  async handle(e: OrderPlacedEvent) {
    await this.notifications.notify(e.tenantId, {
      type: 'order.placed',
      title: `New ${e.channel} order ${e.orderNumber}`,
      message: `A new order worth ${naira(e.total)} came in from ${e.channel}.`,
      data: { orderId: e.orderId, channel: e.channel },
      roles: ['branch_manager', 'sales_representative'],
    });
  }
}

@EventsHandler(OnlineOrderPaidEvent)
export class OrderPaidNotifier implements IEventHandler<OnlineOrderPaidEvent> {
  constructor(private readonly notifications: NotificationsService) {}
  async handle(e: OnlineOrderPaidEvent) {
    await this.notifications.notify(e.tenantId, {
      type: 'order.paid',
      title: `Payment received for ${e.orderNumber}`,
      message: `${naira(e.amount)} was paid online. Prepare the order for fulfilment.`,
      data: { orderId: e.orderId, reference: e.reference },
      roles: ['branch_manager'],
      email: true,
    });
  }
}

export const NotificationEventHandlers = [OrderPlacedNotifier, OrderPaidNotifier];
