import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository, Between, MoreThanOrEqual, LessThanOrEqual, In } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { Order, OrderItem } from './entities';
import { Product } from '../product/entities/product.entity';
import { StockTransaction } from '../product/entities/stock-transaction.entity';
import { OrderStatusEmailService } from './order-status-email.service';
import {
  CreateOrdersDto,
  UpdateOrdersDto,
  UpdateOrderStatusDto,
  CancelOrderDto,
  OrdersQueryDto,
} from './orders.dto';

/** Statuses in which the goods have already left stock. */
const STOCK_DEDUCTED_STATUSES = ['fulfilled', 'ready', 'shipped', 'delivered'];
const TERMINAL_STATUSES = ['cancelled', 'refunded'];

@Injectable()
export class OrdersService {
  constructor(
    @InjectRepository(Order) private orderRepo: Repository<Order>,
    @InjectRepository(OrderItem) private orderItemRepo: Repository<OrderItem>,
    @InjectRepository(Product) private productRepo: Repository<Product>,
    private dataSource: DataSource,
    private orderStatusEmailService: OrderStatusEmailService,
  ) {}

  async create(dto: CreateOrdersDto, tenantId?: string, branchId?: string, userId?: string): Promise<any> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');

    const items = dto.items || [];
    const lines = items.length ? await this.buildLines(items, tenantId, branchId) : [];
    const subtotal = lines.length
      ? this.round(lines.reduce((sum, l) => sum + l.total, 0))
      : Number(dto.subtotal || 0);
    const tax = Number(dto.tax || 0);
    const discount = Number(dto.discount || 0);
    const deliveryFee = Number(dto.deliveryFee || 0);

    const orderId = uuidv4();
    const order = this.orderRepo.create({
      id: orderId,
      tenantId,
      branchId,
      orderNumber: dto.orderNumber || (await this.nextOrderNumber(tenantId)),
      customerId: dto.customerId,
      customerName: dto.customerName,
      channel: dto.channel || 'In-store',
      subtotal,
      tax,
      discount,
      total: this.round(subtotal + tax - discount + deliveryFee),
      deliveryFee,
      status: dto.status || 'pending',
      paymentStatus: dto.paymentStatus || 'unpaid',
      paymentMethod: dto.paymentMethod,
      paymentReference: dto.paymentReference,
      currency: dto.currency,
      notes: dto.notes,
      createdBy: dto.createdBy || userId,
    });

    let notificationId: string | null = null;
    await this.dataSource.transaction(async (manager) => {
      await manager.save(order);

      if (lines.length) {
        await manager.save(
          lines.map((l) =>
            manager.create(OrderItem, {
              id: uuidv4(),
              tenantId,
              branchId,
              orderId,
              productId: l.productId,
              productName: l.productName,
              sku: l.sku,
              quantity: l.quantity,
              unitPrice: l.unitPrice,
              discount: l.discount,
              total: l.total,
              status: 'active',
            }),
          ),
        );
      }

      notificationId = await this.orderStatusEmailService.enqueue(manager, order, order.status);
    });

    if (notificationId) await this.orderStatusEmailService.dispatch(notificationId);
    return this.findOne(orderId, tenantId);
  }

  async findAll(query: OrdersQueryDto = {}, tenantId?: string): Promise<any> {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const where: any = { tenantId };

    if (query.status) where.status = query.status;
    if (query.channel) where.channel = query.channel;
    if (query.search) where.orderNumber = query.search;
    if (query.from && query.to) where.createdAt = Between(new Date(query.from), new Date(query.to));
    else if (query.from) where.createdAt = MoreThanOrEqual(new Date(query.from));
    else if (query.to) where.createdAt = LessThanOrEqual(new Date(query.to));

    const [items, total] = await this.orderRepo.findAndCount({
      where,
      skip: (page - 1) * limit,
      take: limit,
      order: { createdAt: 'DESC' },
    });

    return { items, total, page, limit, totalPages: Math.ceil(total / limit) || 1 };
  }

  async findOne(id: string, tenantId?: string): Promise<any> {
    const order = await this.orderRepo.findOne({ where: { id, tenantId } as any });
    if (!order) throw new NotFoundException(`Order ${id} not found`);

    const items = await this.orderItemRepo.find({ where: { orderId: id } });
    return { ...order, items };
  }

  async findByPaymentReference(reference: string): Promise<Order | null> {
    return this.orderRepo.findOne({ where: { paymentReference: reference } });
  }

  async update(id: string, dto: UpdateOrdersDto, tenantId?: string): Promise<Order> {
    const order = await this.findOrderOrFail(id, tenantId);
    if (TERMINAL_STATUSES.includes(order.status)) {
      throw new ConflictException(`Cannot edit a ${order.status} order`);
    }

    const editable = [
      'orderNumber',
      'customerId',
      'customerName',
      'channel',
      'tax',
      'discount',
      'paymentStatus',
      'paymentMethod',
      'paymentReference',
      'currency',
      'notes',
    ];
    for (const key of editable) {
      if ((dto as any)[key] !== undefined) (order as any)[key] = (dto as any)[key];
    }

    if (dto.tax !== undefined || dto.discount !== undefined) {
      order.total = this.round(
        Number(order.subtotal || 0) + Number(order.tax || 0) - Number(order.discount || 0) + Number(order.deliveryFee || 0),
      );
    }

    return this.orderRepo.save(order);
  }

  async remove(id: string, tenantId?: string): Promise<void> {
    const order = await this.findOrderOrFail(id, tenantId);
    await this.dataSource.transaction(async (manager) => {
      await manager.delete(OrderItem, { orderId: order.id });
      await manager.remove(Order, order);
    });
  }

  // ─── Fulfilment workflow ──────────────────────────────────────────────

  async updateStatus(id: string, dto: UpdateOrderStatusDto, tenantId?: string, userId?: string): Promise<any> {
    switch (dto.status) {
      case 'ready':
        return this.markReady(id, dto, tenantId);
      case 'fulfilled':
        return this.markFulfilled(id, dto, tenantId, userId);
      case 'cancelled':
        return this.cancel(id, { reason: dto.note }, tenantId, userId);
      case 'refunded':
        return this.refund(id, { reason: dto.note }, tenantId, userId);
      default:
        return this.setStatus(id, dto.status, tenantId);
    }
  }

  async setStatus(id: string, status: string, tenantId?: string): Promise<any> {
    const order = await this.findOrderOrFail(id, tenantId);
    if (TERMINAL_STATUSES.includes(order.status) && order.status !== status) {
      throw new ConflictException(`Order is already ${order.status}`);
    }
    if (order.status.toLowerCase() === String(status).toLowerCase()) return order;
    let notificationId: string | null = null;
    order.status = status;
    await this.dataSource.transaction(async (manager) => {
      await manager.save(order);
      notificationId = await this.orderStatusEmailService.enqueue(manager, order, status);
    });
    if (notificationId) await this.orderStatusEmailService.dispatch(notificationId);
    return order;
  }

  async markReady(id: string, _dto: any = {}, tenantId?: string): Promise<any> {
    const order = await this.findOrderOrFail(id, tenantId);
    if (TERMINAL_STATUSES.includes(order.status)) {
      throw new ConflictException(`Cannot mark a ${order.status} order as ready`);
    }
    order.status = 'ready';
    return { record: await this.orderRepo.save(order) };
  }

  /** Fulfilment is where stock actually leaves the shelf. */
  async markFulfilled(id: string, _dto: any = {}, tenantId?: string, userId?: string): Promise<any> {
    const order = await this.findOrderOrFail(id, tenantId);
    if (order.status === 'fulfilled') {
      throw new ConflictException('Order has already been fulfilled');
    }
    if (TERMINAL_STATUSES.includes(order.status)) {
      throw new ConflictException(`Cannot fulfil a ${order.status} order`);
    }
    if (order.channel === 'Online Store' && order.paymentMethod !== 'cod' && order.paymentStatus !== 'paid') {
      throw new ConflictException('Payment must be confirmed before this online order is fulfilled');
    }

    const items = await this.orderItemRepo.find({ where: { orderId: order.id } });
    const lines = this.toLines(items);

    let notificationId: string | null = null;
    await this.dataSource.transaction(async (manager) => {
      await this.applyStock(manager, lines, order, 'stock_out', userId);
      order.status = 'fulfilled';
      await manager.save(order);
      notificationId = await this.orderStatusEmailService.enqueue(manager, order, order.status);
    });

    if (notificationId) await this.orderStatusEmailService.dispatch(notificationId);
    return { record: order };
  }

  async cancel(id: string, dto: CancelOrderDto = {}, tenantId?: string, userId?: string): Promise<any> {
    const order = await this.findOrderOrFail(id, tenantId);
    if (TERMINAL_STATUSES.includes(order.status)) {
      throw new ConflictException(`Order is already ${order.status}`);
    }
    // Cancelling a fulfilled order is really a return: put the stock back.
    const shouldRestock = STOCK_DEDUCTED_STATUSES.includes(order.status);

    let notificationId: string | null = null;
    await this.dataSource.transaction(async (manager) => {
      if (shouldRestock) {
        const items = await manager.find(OrderItem, { where: { orderId: order.id } });
        await this.applyStock(manager, this.toLines(items), order, 'stock_in', userId);
      }
      order.status = 'cancelled';
      if (dto.reason) {
        order.notes = `${order.notes ? order.notes + ' | ' : ''}Cancelled: ${dto.reason}`;
      }
      await manager.save(order);
      notificationId = await this.orderStatusEmailService.enqueue(manager, order, order.status);
    });

    if (notificationId) await this.orderStatusEmailService.dispatch(notificationId);
    return { record: order, restocked: shouldRestock };
  }

  async refund(id: string, dto: CancelOrderDto = {}, tenantId?: string, userId?: string): Promise<any> {
    const order = await this.findOrderOrFail(id, tenantId);
    if (order.status === 'refunded') {
      throw new ConflictException('Order has already been refunded');
    }
    const shouldRestock = STOCK_DEDUCTED_STATUSES.includes(order.status);

    await this.dataSource.transaction(async (manager) => {
      if (shouldRestock) {
        const items = await manager.find(OrderItem, { where: { orderId: order.id } });
        await this.applyStock(manager, this.toLines(items), order, 'stock_in', userId);
      }
      order.status = 'refunded';
      order.paymentStatus = 'refunded';
      if (dto.reason) {
        order.notes = `${order.notes ? order.notes + ' | ' : ''}Refund: ${dto.reason}`;
      }
      await manager.save(order);
    });

    return { record: order, restocked: shouldRestock };
  }

  /**
   * Produce the printable receipt payload for an order.
   */
  async printReceipt(id: string, tenantId?: string, userId?: string): Promise<any> {
    const order = await this.findOne(id, tenantId);
    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      issuedAt: new Date().toISOString(),
      issuedBy: userId,
      customer: order.customerName || null,
      channel: order.channel,
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      lines: (order.items || []).map((item: OrderItem) => ({
        name: item.productName,
        sku: item.sku,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        discount: item.discount,
        total: item.total,
      })),
      subtotal: order.subtotal,
      tax: order.tax,
      discount: order.discount,
      total: order.total,
      deliveryFee: order.deliveryFee,
    };
  }

  async listStatusNotifications(id: string, tenantId?: string): Promise<any> {
    return this.orderStatusEmailService.listForOrder(id, tenantId || '');
  }

  async retryStatusNotification(id: string, status: string, tenantId?: string): Promise<any> {
    return this.orderStatusEmailService.retry(id, status, tenantId || '');
  }

  // ─── Helpers ──────────────────────────────────────────────────────────

  private async findOrderOrFail(id: string, tenantId?: string): Promise<Order> {
    const order = await this.orderRepo.findOne({ where: { id, tenantId } as any });
    if (!order) throw new NotFoundException(`Order ${id} not found`);
    return order;
  }

  private toLines(items: OrderItem[]) {
    return items.map((i) => ({
      productId: i.productId,
      quantity: Number(i.quantity || 0),
      unitPrice: Number(i.unitPrice || 0),
    }));
  }

  private async buildLines(
    items: { productId: string; quantity: number; unitPrice?: number; discount?: number; productName?: string; sku?: string }[],
    tenantId: string,
    branchId?: string,
  ) {
    const productIds = items.map((i) => i.productId);
    const products = await this.productRepo.find({
      where: { tenantId, id: In(productIds) } as any,
    });
    const byId = new Map(products.map((p) => [p.id, p]));

    return items.map((item) => {
      const product = byId.get(item.productId);
      if (!product) throw new NotFoundException(`Product ${item.productId} not found for this tenant`);
      const unitPrice = Number(item.unitPrice ?? product.sellingPrice ?? 0);
      const discount = Number(item.discount || 0);
      return {
        productId: product.id,
        productName: product.name || item.productName,
        sku: product.sku || item.sku,
        quantity: item.quantity,
        unitPrice,
        discount,
        total: this.round(unitPrice * item.quantity - discount),
      };
    });
  }

  private async applyStock(
    manager: any,
    lines: { productId?: string; quantity: number; unitPrice: number }[],
    order: Order,
    type: 'stock_in' | 'stock_out',
    userId?: string,
  ): Promise<void> {
    for (const line of lines) {
      if (!line.productId || !line.quantity) continue;

      const product = await manager.findOne(Product, { where: { id: line.productId } });
      if (!product) continue;

      if (type === 'stock_out' && product.stockQty < line.quantity) {
        throw new ConflictException(
          `Insufficient stock for ${product.name}. Available: ${product.stockQty}, requested: ${line.quantity}`,
        );
      }

      product.stockQty =
        type === 'stock_out' ? product.stockQty - line.quantity : product.stockQty + line.quantity;
      await manager.save(product);

      await manager.save(
        manager.create(StockTransaction, {
          id: uuidv4(),
          tenantId: order.tenantId,
          productId: product.id,
          branchId: order.branchId,
          type,
          quantity: line.quantity,
          sellingPrice: line.unitPrice,
          orderId: order.id,
          userId,
          reference: order.orderNumber,
        }),
      );
    }
  }

  private async nextOrderNumber(tenantId: string): Promise<string> {
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const count = await this.orderRepo.count({ where: { tenantId } });
    return `ORD-${stamp}-${String(count + 1).padStart(5, '0')}`;
  }

  private round(value: number): number {
    return Math.round((Number(value) || 0) * 100) / 100;
  }
}
