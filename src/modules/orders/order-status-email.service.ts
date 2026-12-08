import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { EmailService } from '../../integrations/email/email.service';
import { Customer } from '../customers/entities';
import { Order } from './entities';
import { OrderStatusEmailOutbox } from './order-status-email.entity';
import { renderBrandedEmail } from '../../integrations/email/email-template';

const STATUS_LABELS: Record<string, string> = {
  new: 'New',
  processing: 'Processing',
  fulfilled: 'Fulfilled',
  cancelled: 'Cancelled',
};

const STATUS_ALIASES: Record<string, string> = { pending: 'new' };

@Injectable()
export class OrderStatusEmailService {
  private readonly logger = new Logger(OrderStatusEmailService.name);

  constructor(
    @InjectRepository(OrderStatusEmailOutbox)
    private readonly outboxRepo: Repository<OrderStatusEmailOutbox>,
    @InjectRepository(Order)
    private readonly orderRepo: Repository<Order>,
    @InjectRepository(Customer)
    private readonly customerRepo: Repository<Customer>,
    private readonly emailService: EmailService,
  ) {}

  canonicalStatus(status: string): string | null {
    const normalized = String(status || '').trim().toLowerCase();
    const canonical = STATUS_ALIASES[normalized] || normalized;
    return STATUS_LABELS[canonical] ? canonical : null;
  }

  async enqueue(manager: EntityManager, order: Order, status: string): Promise<string | null> {
    const canonicalStatus = this.canonicalStatus(status);
    if (!canonicalStatus) return null;

    const result = await manager
      .createQueryBuilder()
      .insert()
      .into(OrderStatusEmailOutbox)
      .values({
        orderId: order.id,
        tenantId: order.tenantId,
        orderStatus: canonicalStatus,
        deliveryStatus: 'pending',
        attemptCount: 0,
      })
      .orIgnore()
      .returning(['id'])
      .execute();

    return result.identifiers?.[0]?.id || result.raw?.[0]?.id || null;
  }

  async dispatch(id: string): Promise<OrderStatusEmailOutbox | null> {
    const claim = await this.outboxRepo
      .createQueryBuilder()
      .update(OrderStatusEmailOutbox)
      .set({
        deliveryStatus: 'sending',
        attemptCount: () => '"attemptCount" + 1',
        lastAttemptAt: new Date(),
        lastError: null,
      })
      .where('id = :id AND "deliveryStatus" IN (:...states)', { id, states: ['pending', 'failed'] })
      .execute();

    if (claim.affected !== 1) return this.outboxRepo.findOne({ where: { id } });

    const outbox = await this.outboxRepo.findOne({ where: { id } });
    if (!outbox) return null;

    try {
      const order = await this.orderRepo.findOne({ where: { id: outbox.orderId } });
      if (!order) throw new Error('Order no longer exists');
      const recipient = await this.resolveRecipient(order);
      if (!recipient) throw new Error('Customer email address is missing');

      const configurationError = await this.emailService.getConfigurationError();
      if (configurationError) throw new Error(configurationError);

      await this.outboxRepo.update(id, { recipientEmail: recipient });
      const label = STATUS_LABELS[outbox.orderStatus] || outbox.orderStatus;
      const orderNumber = order.orderNumber || order.id;
      const subject = `Order ${orderNumber}: ${label}`;
      const safeOrderNumber = escapeHtml(orderNumber);
      const safeLabel = escapeHtml(label);
      const html = renderBrandedEmail({
        preheader: `Your order is now ${label.toLowerCase()}.`,
        title: `Order ${safeLabel}`,
        greeting: 'Hello,',
        paragraphs: [`Your order <strong>${safeOrderNumber}</strong> is now ${safeLabel.toLowerCase()}.`],
      });
      const text = `Your order ${orderNumber} is now ${label.toLowerCase()}.`;
      const delivery = await this.emailService.send({
        to: recipient,
        subject,
        html,
        text,
        idempotencyKey: `order-status-${outbox.id}`,
      });

      await this.outboxRepo.update(id, {
        deliveryStatus: 'delivered',
        provider: delivery.provider,
        providerMessageId: delivery.id || null,
        deliveredAt: new Date(),
        lastError: null,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Email delivery failed';
      this.logger.warn(`Order status email ${id} failed: ${message}`);
      await this.outboxRepo.update(id, { deliveryStatus: 'failed', lastError: message.slice(0, 4000) });
    }

    return this.outboxRepo.findOne({ where: { id } });
  }

  async listForOrder(orderId: string, tenantId: string): Promise<OrderStatusEmailOutbox[]> {
    await this.findOrder(orderId, tenantId);
    return this.outboxRepo.find({
      where: { orderId, tenantId },
      order: { createdAt: 'ASC' },
    });
  }

  async retry(orderId: string, status: string, tenantId: string): Promise<OrderStatusEmailOutbox> {
    await this.findOrder(orderId, tenantId);
    const canonicalStatus = this.canonicalStatus(status);
    if (!canonicalStatus) throw new NotFoundException('Notification status not found');

    const notification = await this.outboxRepo.findOne({
      where: { orderId, tenantId, orderStatus: canonicalStatus },
    });
    if (!notification) throw new NotFoundException('Order status notification not found');
    if (notification.deliveryStatus === 'delivered') return notification;

    if (notification.deliveryStatus === 'sending') {
      const staleAt = Date.now() - 5 * 60 * 1000;
      if (!notification.lastAttemptAt || notification.lastAttemptAt.getTime() > staleAt) {
        throw new ConflictException('This notification is currently being sent');
      }
      await this.outboxRepo.update(notification.id, {
        deliveryStatus: 'pending',
        lastError: 'Previous send attempt timed out; retrying with the same provider idempotency key.',
      });
    }

    const result = await this.dispatch(notification.id);
    if (!result) throw new NotFoundException('Order status notification not found');
    return result;
  }

  private async findOrder(orderId: string, tenantId: string): Promise<Order> {
    const order = await this.orderRepo.findOne({ where: { id: orderId, tenantId } as any });
    if (!order) throw new NotFoundException(`Order ${orderId} not found`);
    return order;
  }

  private async resolveRecipient(order: Order): Promise<string | null> {
    const metadataEmail = this.emailFromNotes(order.notes);
    if (metadataEmail) return metadataEmail;

    if (!order.customerId) return null;
    const customer = await this.customerRepo.findOne({
      where: { id: order.customerId, tenantId: order.tenantId } as any,
    });
    return customer?.email?.trim() || null;
  }

  private emailFromNotes(notes?: string): string | null {
    if (!notes) return null;
    try {
      const metadata = JSON.parse(notes);
      const candidate =
        metadata?.customerEmail ||
        metadata?.email ||
        metadata?.customer?.email ||
        metadata?.metadata?.customerEmail;
      return typeof candidate === 'string' && candidate.trim() ? candidate.trim() : null;
    } catch {
      return null;
    }
  }
}

function escapeHtml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
