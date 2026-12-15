/**
 * Domain events published when money moves. Publishing through the CQRS
 * EventBus keeps the payment webhook decoupled from the modules that react
 * (subscriptions, wallet, notifications) and avoids circular module imports.
 */

/** A provider-verified payment succeeded (any purpose). */
export class PaymentSucceededEvent {
  constructor(
    public readonly reference: string,
    public readonly amount: number,
    public readonly currency: string,
    public readonly provider: string,
    public readonly metadata: Record<string, any> = {},
  ) {}
}

/** An online-store order was paid through a payment gateway. */
export class OnlineOrderPaidEvent {
  constructor(
    public readonly tenantId: string,
    public readonly orderId: string,
    public readonly orderNumber: string,
    public readonly amount: number,
    public readonly provider: string,
    public readonly reference: string,
  ) {}
}

/** A new order arrived from a customer-facing channel (store or marketplace). */
export class OrderPlacedEvent {
  constructor(
    public readonly tenantId: string,
    public readonly orderId: string,
    public readonly orderNumber: string,
    public readonly channel: string,
    public readonly total: number,
  ) {}
}

/** An order moved to a new status (fulfilled, delivered, cancelled, refunded...). */
export class OrderStatusChangedEvent {
  constructor(
    public readonly tenantId: string,
    public readonly orderId: string,
    public readonly orderNumber: string,
    public readonly status: string,
    public readonly paymentStatus: string,
  ) {}
}
