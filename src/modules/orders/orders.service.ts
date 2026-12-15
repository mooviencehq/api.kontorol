import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository, Between, MoreThanOrEqual, LessThanOrEqual, In } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { Order, OrderItem } from './entities';
import { Product } from '../product/entities/product.entity';
import { StockTransaction } from '../product/entities/stock-transaction.entity';
import { Sale, SaleItem } from '../pos/entities';
import { Income } from '../finance/entities';
import { OrderStatusEmailService } from './order-status-email.service';
import { EventBus } from '@nestjs/cqrs';
import { OnlineOrderPaidEvent, OrderPlacedEvent, OrderStatusChangedEvent } from '../../common/events/payment.events';
import { boundedLineDiscount, computeTotals, resolveTaxRate } from '../../common/pricing';
import { rangeEnd } from '../../common/dates';
import {
  CreateOrdersDto,
  UpdateOrdersDto,
  UpdateOrderStatusDto,
  CancelOrderDto,
  OrdersQueryDto,
  PosOrderCheckoutDto,
} from './orders.dto';

/** Statuses in which the goods have already left stock. */
const STOCK_DEDUCTED_STATUSES = ['fulfilled', 'shipped', 'delivered'];
const TERMINAL_STATUSES = ['cancelled', 'refunded'];

@Injectable()
export class OrdersService {
  constructor(
    @InjectRepository(Order) private orderRepo: Repository<Order>,
    @InjectRepository(OrderItem) private orderItemRepo: Repository<OrderItem>,
    @InjectRepository(Product) private productRepo: Repository<Product>,
    private dataSource: DataSource,
    private orderStatusEmailService: OrderStatusEmailService,
    private eventBus: EventBus,
  ) {}

  /**
   * `options.trustedPrices` is only for server-side callers (online store,
   * marketplace) that have already priced each line from their own catalogue;
   * the HTTP controller never sets it.
   */
  async create(
    dto: CreateOrdersDto,
    tenantId?: string,
    branchId?: string,
    userId?: string,
    options: { trustedPrices?: boolean; skipTax?: boolean } = {},
  ): Promise<any> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');

    const items = dto.items || [];
    const lines = items.length ? await this.buildLines(items, tenantId, branchId, options.trustedPrices) : [];
    if (!lines.length) throw new BadRequestException('Add at least one item to the order');
    const deliveryFee = Number(dto.deliveryFee || 0);
    if (!Number.isFinite(deliveryFee) || deliveryFee < 0) throw new BadRequestException('Delivery fee cannot be negative');
    const taxRate = options.skipTax ? 0 : await resolveTaxRate(this.dataSource.manager, tenantId, branchId);
    const { subtotal, tax, discount } = computeTotals(lines.map((l) => l.total), dto.discount, taxRate);

    const orderId = uuidv4();
    let notificationId: string | null = null;
    await this.dataSource.transaction(async (manager) => {
      const order = this.orderRepo.create({
        id: orderId,
        tenantId,
        branchId,
        orderNumber: await this.nextOrderNumber(manager, tenantId),
        customerId: dto.customerId,
        customerName: dto.customerName,
        channel: dto.channel || 'In-store',
        subtotal,
        tax,
        discount,
        total: this.round(subtotal + tax - discount + deliveryFee),
        deliveryFee,
        status: dto.status || 'active',
        paymentStatus: dto.paymentStatus || 'unpaid',
        paymentMethod: dto.paymentMethod,
        paymentReference: dto.paymentReference,
        currency: dto.currency,
        notes: dto.notes,
        createdBy: dto.createdBy || userId,
      });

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
    const created = await this.findOne(orderId, tenantId);
    if (created.channel && created.channel !== 'In-store') {
      this.eventBus.publish(new OrderPlacedEvent(tenantId, created.id, created.orderNumber, created.channel, Number(created.total || 0)));
    }
    return created;
  }

  async findAll(query: OrdersQueryDto = {}, tenantId?: string): Promise<any> {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const where: any = { tenantId };

    if (query.status) where.status = query.status;
    if (query.channel) where.channel = query.channel;
    if (query.search) where.orderNumber = query.search;
    if (query.from && query.to) where.createdAt = Between(new Date(query.from), rangeEnd(query.to));
    else if (query.from) where.createdAt = MoreThanOrEqual(new Date(query.from));
    else if (query.to) where.createdAt = LessThanOrEqual(rangeEnd(query.to));

    const [items, total] = await this.orderRepo.findAndCount({
      where,
      skip: (page - 1) * limit,
      take: limit,
      order: { createdAt: 'DESC' },
    });

    const itemLines = items.length
      ? await this.orderItemRepo.find({ where: { tenantId, orderId: In(items.map((order) => order.id)) } })
      : [];
    const linesByOrder = new Map<string, OrderItem[]>();
    for (const line of itemLines) {
      const current = linesByOrder.get(line.orderId || '') || [];
      current.push(line);
      linesByOrder.set(line.orderId || '', current);
    }
    return {
      items: items.map((order) => ({ ...order, items: linesByOrder.get(order.id) || [] })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  async findPosEligible(branchId?: string, userBranchId?: string, tenantId?: string): Promise<any[]> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    if (userBranchId && branchId && userBranchId !== branchId) {
      throw new ForbiddenException('You cannot view POS orders for another outlet');
    }
    const outletId = userBranchId || branchId;
    if (!outletId) throw new BadRequestException('Select an outlet before loading POS orders');

    const orders = await this.orderRepo.createQueryBuilder('order')
      .where('order.tenantId = :tenantId', { tenantId })
      .andWhere('order.branchId = :branchId', { branchId: outletId })
      .andWhere("LOWER(COALESCE(order.paymentStatus, 'unpaid')) = 'unpaid'")
      .andWhere("LOWER(COALESCE(order.status, '')) NOT IN ('fulfilled', 'completed', 'shipped', 'delivered', 'cancelled', 'refunded', 'returned')")
      .orderBy('order.createdAt', 'DESC')
      .take(100)
      .getMany();
    if (!orders.length) return [];

    const orderIds = orders.map((order) => order.id);
    const items = await this.orderItemRepo.find({
      where: { tenantId, orderId: In(orderIds), status: 'active' },
    });
    const itemsByOrder = new Map<string, OrderItem[]>();
    for (const item of items) {
      const current = itemsByOrder.get(item.orderId || '') || [];
      current.push(item);
      itemsByOrder.set(item.orderId || '', current);
    }

    return orders.flatMap((order) => {
      const orderItems = itemsByOrder.get(order.id) || [];
      const hasCheckableItems = orderItems.length > 0
        && orderItems.every((item) => Boolean(item.productId) && Number(item.quantity) > 0);
      return hasCheckableItems ? [{ ...order, items: orderItems }] : [];
    });
  }

  async checkoutPosOrder(
    id: string,
    dto: PosOrderCheckoutDto,
    tenantId?: string,
    branchId?: string,
    userId?: string,
  ): Promise<any> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    if (!branchId) throw new BadRequestException('Select an outlet before checking out an order');
    if (dto.confirmedPayment !== true) throw new BadRequestException('Confirm that payment has been received');
    if (dto.paymentMethod === 'bank_transfer' && !dto.paymentReference?.trim()) {
      throw new BadRequestException('A bank transfer reference is required');
    }

    let notificationId: string | null = null;
    const sale = await this.dataSource.transaction(async (manager) => {
      const orders = manager.getRepository(Order);
      const order = await orders.findOne({
        where: { id, tenantId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!order) throw new NotFoundException(`Order ${id} not found`);
      if (order.branchId && order.branchId !== branchId) {
        throw new ForbiddenException('This order belongs to another outlet');
      }
      if (String(order.paymentStatus || 'unpaid').toLowerCase() !== 'unpaid') {
        throw new ConflictException('Only unpaid orders can be checked out');
      }
      if (['fulfilled', 'completed', 'shipped', 'delivered', 'cancelled', 'refunded', 'returned']
        .includes(String(order.status || '').toLowerCase())) {
        throw new ConflictException(`Cannot check out a ${order.status} order`);
      }

      const orderItems = await manager.getRepository(OrderItem).createQueryBuilder('item')
        .where('item.tenantId = :tenantId AND item.orderId = :orderId AND item.status = :status', {
          tenantId,
          orderId: order.id,
          status: 'active',
        })
        .setLock('pessimistic_write')
        .getMany();
      if (!orderItems.length) throw new BadRequestException('This order has no items to check out');
      if (orderItems.some((item) => !item.productId || Number(item.quantity) < 1)) {
        throw new BadRequestException('Every order item must have a product and a positive quantity');
      }

      const sales = manager.getRepository(Sale);
      const existingSale = await sales.findOne({
        where: { tenantId, orderId: order.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (existingSale) throw new ConflictException('This order already has a POS transaction');

      const checkoutBranchId = order.branchId || branchId;
      const saleRecord = sales.create({
        tenantId,
        branchId: checkoutBranchId,
        orderId: order.id,
        receiptNumber: order.orderNumber || order.id,
        customerId: order.customerId,
        customerName: order.customerName,
        subtotal: Number(order.subtotal || 0),
        tax: Number(order.tax || 0),
        discount: Number(order.discount || 0),
        total: Number(order.total || 0),
        paymentMethod: dto.paymentMethod,
        status: 'completed',
        cashierId: userId,
        notes: `POS checkout for order ${order.orderNumber || order.id}`,
      });
      const savedSale = await sales.save(saleRecord);

      const saleItems = manager.getRepository(SaleItem);
      await saleItems.save(orderItems.map((item) => saleItems.create({
        tenantId,
        branchId: checkoutBranchId,
        saleId: savedSale.id,
        productId: item.productId,
        productName: item.productName,
        sku: item.sku,
        quantity: Number(item.quantity),
        unitPrice: Number(item.unitPrice || 0),
        discount: Number(item.discount || 0),
        total: Number(item.total ?? (Number(item.unitPrice || 0) * Number(item.quantity) - Number(item.discount || 0))),
        status: 'active',
      })));

      order.branchId = checkoutBranchId;
      for (const item of orderItems) item.branchId = checkoutBranchId;
      await manager.save(orderItems);
      await this.applyStock(manager, this.toLines(orderItems), order, 'stock_out', userId);

      order.paymentStatus = 'paid';
      order.paymentMethod = dto.paymentMethod;
      if (dto.paymentReference?.trim()) order.paymentReference = dto.paymentReference.trim();
      order.status = 'fulfilled';
      await orders.save(order);

      const incomeRepo = manager.getRepository(Income);
      await incomeRepo.save(incomeRepo.create({
        tenantId,
        branchId: checkoutBranchId,
        orderId: order.id,
        source: 'pos_sale',
        amount: Number(order.total || 0),
        description: `POS checkout for order ${order.orderNumber || order.id}`,
        date: new Date(),
        status: 'active',
        createdBy: userId,
      }));

      notificationId = await this.orderStatusEmailService.enqueue(manager, order, order.status);
      return savedSale;
    });

    if (notificationId) await this.orderStatusEmailService.dispatch(notificationId);
    const saleItems = await this.dataSource.getRepository(SaleItem).find({ where: { saleId: sale.id } });
    return { order: await this.findOne(id, tenantId), sale: { ...sale, items: saleItems } };
  }

  async findOne(id: string, tenantId?: string): Promise<any> {
    const order = await this.orderRepo.findOne({ where: { id, tenantId } as any });
    if (!order) throw new NotFoundException(`Order ${id} not found`);

    const items = await this.orderItemRepo.find({ where: { orderId: id } });
    return { ...order, items };
  }

  /**
   * Mark an order paid from a provider-verified payment. Checks the amount and
   * currency, flips unpaid -> paid atomically (so webhook and browser verify
   * can't double-apply) and publishes OnlineOrderPaidEvent once.
   */
  async confirmGatewayPayment(payment: {
    reference: string; amount: number; currency: string; provider: string;
  }): Promise<{ order: Order | null; applied: boolean }> {
    const order = await this.findByPaymentReference(payment.reference);
    if (!order) return { order: null, applied: false };
    if (Number(payment.amount).toFixed(2) !== Number(order.total).toFixed(2) ||
        String(payment.currency).toUpperCase() !== String(order.currency || 'NGN').toUpperCase()) {
      throw new BadRequestException('Verified payment does not match the linked order');
    }
    const result = await this.orderRepo.createQueryBuilder()
      .update(Order)
      .set({ paymentStatus: 'paid', status: () => `CASE WHEN status = 'pending' THEN 'confirmed' ELSE status END` } as any)
      .where('id = :id AND "paymentStatus" <> :paid', { id: order.id, paid: 'paid' })
      .execute();
    const applied = Boolean(result.affected);
    const fresh = await this.orderRepo.findOne({ where: { id: order.id } });
    if (applied && fresh) {
      this.eventBus.publish(new OnlineOrderPaidEvent(
        fresh.tenantId!, fresh.id, fresh.orderNumber || fresh.id, Number(fresh.total || 0), payment.provider, payment.reference,
      ));
      const notificationId = await this.orderStatusEmailService.enqueue(this.dataSource.manager, fresh, fresh.status);
      if (notificationId) await this.orderStatusEmailService.dispatch(notificationId).catch(() => undefined);
    }
    return { order: fresh, applied };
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
      'customerId',
      'customerName',
      'channel',
      'paymentStatus',
      'paymentMethod',
      'paymentReference',
      'currency',
      'notes',
    ];
    for (const key of editable) {
      if ((dto as any)[key] !== undefined) (order as any)[key] = (dto as any)[key];
    }

    // A discount change re-prices the order with the current tax rate; tax
    // itself is never taken from the client.
    if (dto.discount !== undefined) {
      const taxRate = await resolveTaxRate(this.dataSource.manager, order.tenantId!, order.branchId);
      const totals = computeTotals([Number(order.subtotal || 0)], dto.discount, taxRate, Number(order.deliveryFee || 0));
      order.discount = totals.discount;
      order.tax = totals.tax;
      order.total = totals.total;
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
      case 'processing':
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
    this.publishStatus(order);
    return order;
  }

  private publishStatus(order: Order) {
    this.eventBus.publish(new OrderStatusChangedEvent(
      order.tenantId!, order.id, order.orderNumber || order.id, order.status, String(order.paymentStatus || ''),
    ));
  }

  async markReady(id: string, _dto: any = {}, tenantId?: string): Promise<any> {
    let notificationId: string | null = null;
    const order = await this.dataSource.transaction(async (manager) => {
      const record = await manager.getRepository(Order).findOne({
        where: { id, tenantId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!record) throw new NotFoundException(`Order ${id} not found`);
      if (TERMINAL_STATUSES.includes(record.status) || ['fulfilled', 'shipped', 'delivered'].includes(record.status)) {
        throw new ConflictException(`Cannot mark a ${record.status} order as ready`);
      }
      record.status = 'processing';
      await manager.save(record);
      notificationId = await this.orderStatusEmailService.enqueue(manager, record, record.status);
      return record;
    });
    if (notificationId) await this.orderStatusEmailService.dispatch(notificationId);
    return { record: order };
  }

  /** Fulfilment is where stock actually leaves the shelf. */
  async markFulfilled(id: string, _dto: any = {}, tenantId?: string, userId?: string): Promise<any> {
    let notificationId: string | null = null;
    const order = await this.dataSource.transaction(async (manager) => {
      const record = await manager.getRepository(Order).findOne({
        where: { id, tenantId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!record) throw new NotFoundException(`Order ${id} not found`);
      if (record.status === 'fulfilled') throw new ConflictException('Order has already been fulfilled');
      if (TERMINAL_STATUSES.includes(record.status)) {
        throw new ConflictException(`Cannot fulfil a ${record.status} order`);
      }
      if (record.channel === 'Online Store' && record.paymentMethod !== 'cod' && record.paymentStatus !== 'paid') {
        throw new ConflictException('Payment must be confirmed before this online order is fulfilled');
      }

      const items = await manager.getRepository(OrderItem).createQueryBuilder('item')
        .where('item.tenantId = :tenantId AND item.orderId = :orderId', { tenantId, orderId: record.id })
        .setLock('pessimistic_write')
        .getMany();
      const lines = this.toLines(items);
      await this.applyStock(manager, lines, record, 'stock_out', userId);
      record.status = 'fulfilled';
      await manager.save(record);
      notificationId = await this.orderStatusEmailService.enqueue(manager, record, record.status);
      return record;
    });

    if (notificationId) await this.orderStatusEmailService.dispatch(notificationId);
    this.publishStatus(order);
    return { record: order };
  }

  async cancel(id: string, dto: CancelOrderDto = {}, tenantId?: string, userId?: string): Promise<any> {
    let notificationId: string | null = null;
    const result = await this.dataSource.transaction(async (manager) => {
      const order = await manager.getRepository(Order).findOne({
        where: { id, tenantId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!order) throw new NotFoundException(`Order ${id} not found`);
      if (TERMINAL_STATUSES.includes(order.status)) {
        throw new ConflictException(`Order is already ${order.status}`);
      }
      const shouldRestock = STOCK_DEDUCTED_STATUSES.includes(order.status);
      if (shouldRestock) {
        const items = await manager.getRepository(OrderItem).createQueryBuilder('item')
          .where('item.tenantId = :tenantId AND item.orderId = :orderId', { tenantId, orderId: order.id })
          .setLock('pessimistic_write')
          .getMany();
        await this.applyStock(manager, this.toLines(items), order, 'stock_in', userId);
      }
      order.status = 'cancelled';
      if (dto.reason) {
        order.notes = `${order.notes ? order.notes + ' | ' : ''}Cancelled: ${dto.reason}`;
      }
      await manager.save(order);
      notificationId = await this.orderStatusEmailService.enqueue(manager, order, order.status);
      return { order, restocked: shouldRestock };
    });

    if (notificationId) await this.orderStatusEmailService.dispatch(notificationId);
    this.publishStatus(result.order);
    return { record: result.order, restocked: result.restocked };
  }

  async refund(id: string, dto: CancelOrderDto = {}, tenantId?: string, userId?: string): Promise<any> {
    const result = await this.dataSource.transaction(async (manager) => {
      const order = await manager.getRepository(Order).findOne({
        where: { id, tenantId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!order) throw new NotFoundException(`Order ${id} not found`);
      if (order.status === 'refunded') throw new ConflictException('Order has already been refunded');
      const shouldRestock = STOCK_DEDUCTED_STATUSES.includes(order.status);
      if (shouldRestock) {
        const items = await manager.getRepository(OrderItem).createQueryBuilder('item')
          .where('item.tenantId = :tenantId AND item.orderId = :orderId', { tenantId, orderId: order.id })
          .setLock('pessimistic_write')
          .getMany();
        await this.applyStock(manager, this.toLines(items), order, 'stock_in', userId);
      }
      const wasPaid = order.paymentStatus === 'paid';
      order.status = 'refunded';
      order.paymentStatus = wasPaid ? 'refunded' : order.paymentStatus;
      if (dto.reason) {
        order.notes = `${order.notes ? order.notes + ' | ' : ''}Refund: ${dto.reason}`;
      }
      await manager.save(order);
      return { order, restocked: shouldRestock };
    });

    this.publishStatus(result.order);
    return { record: result.order, restocked: result.restocked };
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
    items: { productId?: string; sku?: string; quantity: number; unitPrice?: number; discount?: number; productName?: string }[],
    tenantId: string,
    branchId?: string,
    trustedPrices = false,
  ) {
    if (items.some((item) => !item.productId && !item.sku?.trim())) {
      throw new BadRequestException('Each order item must include a product ID or SKU');
    }
    const productIds = items.map((item) => item.productId).filter((value): value is string => Boolean(value));
    const skus = items.map((item) => item.sku?.trim()).filter((value): value is string => Boolean(value));
    const conditions: any[] = [];
    if (productIds.length) conditions.push({ tenantId, id: In(productIds) });
    if (skus.length) conditions.push({ tenantId, sku: In(skus) });
    const products = await this.productRepo.find({ where: conditions });
    const byId = new Map(products.map((p) => [p.id, p]));
    const bySku = new Map(products.map((p) => [p.sku, p]));

    return items.map((item) => {
      const product = (item.productId ? byId.get(item.productId) : undefined)
        || (item.sku ? bySku.get(item.sku.trim()) : undefined);
      if (!product) throw new NotFoundException(`Product ${item.productId || item.sku} not found for this tenant`);
      if (product.isActive === false) {
        throw new ConflictException(`Product ${product.name} is inactive and cannot be added to an order`);
      }
      if (branchId && product.branchId && product.branchId !== branchId) {
        throw new BadRequestException(`Product ${product.name} is not available at this outlet`);
      }
      // Price always comes from the product record, never from the client.
      const unitPrice = this.round(Number(trustedPrices && item.unitPrice !== undefined ? item.unitPrice : product.sellingPrice ?? 0));
      const quantity = Number(item.quantity);
      if (!Number.isInteger(quantity) || quantity < 1) throw new BadRequestException(`Invalid quantity for ${product.name}`);
      const discount = boundedLineDiscount(item.discount, unitPrice, quantity, product.name);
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
    for (const line of [...lines].sort((a, b) => String(a.productId).localeCompare(String(b.productId)))) {
      if (!line.productId || !line.quantity) continue;

      const product = await manager.findOne(Product, {
        where: { id: line.productId, tenantId: order.tenantId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!product) throw new NotFoundException(`Product ${line.productId} not found for this tenant`);
      if (type === 'stock_out' && product.isActive === false) {
        throw new ConflictException(`${product.name} is inactive and cannot be sold`);
      }
      if (product.branchId && order.branchId && product.branchId !== order.branchId) {
        throw new ConflictException(`${product.name} is not stocked at this outlet`);
      }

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

  private async nextOrderNumber(manager: EntityManager, tenantId: string): Promise<string> {
    await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`orders:${tenantId}`]);

    const orders = manager.getRepository(Order);
    let sequence = (await orders.count({ where: { tenantId } })) + 1;
    let orderNumber = `Order-${sequence}`;
    while (await orders.findOne({ where: { tenantId, orderNumber } })) {
      sequence += 1;
      orderNumber = `Order-${sequence}`;
    }

    return orderNumber;
  }

  private round(value: number): number {
    return Math.round((Number(value) || 0) * 100) / 100;
  }
}
