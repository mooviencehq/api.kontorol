import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository, Between, MoreThanOrEqual, LessThanOrEqual, In } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { Sale, SaleItem } from './entities';
import { Product } from '../product/entities/product.entity';
import { StockTransaction } from '../product/entities/stock-transaction.entity';
import { CreatePosDto, UpdatePosDto, RefundPosDto, PosQueryDto } from './pos.dto';
import { Customer, CustomerLedger } from '../customers/entities';
import { Branch } from '../../tenant/entities/tenant.entity';
import { PaymentService } from '../../integrations/payment/payment.service';
import { boundedLineDiscount, computeTotals, resolveTaxRate, roundMoney } from '../../common/pricing';
import { EntityManager } from 'typeorm';
import { BusinessSettings } from '../settings/entities';
import { dayBounds, rangeEnd } from '../../common/dates';

interface SaleLine {
  productId?: string;
  productName?: string;
  sku?: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  total: number;
  lineId?: string;
}

@Injectable()
export class PosService {
  constructor(
    @InjectRepository(Sale) private saleRepo: Repository<Sale>,
    @InjectRepository(SaleItem) private saleItemRepo: Repository<SaleItem>,
    @InjectRepository(Product) private productRepo: Repository<Product>,
    private dataSource: DataSource,
    private paymentService: PaymentService,
  ) {}

  // ─── Sales ────────────────────────────────────────────────────────────

  /**
   * Record a sale. Stock is deducted immediately unless the sale is held
   * (held carts only reserve lines; stock moves when the sale is resumed).
   */
  async create(dto: CreatePosDto, tenantId?: string, branchId?: string, userId?: string): Promise<any> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');

    const status = dto.status === 'held' ? 'held' : 'completed';
    const items = dto.items || [];
    if (!items.length) throw new BadRequestException('Add at least one item to the sale');

    const outletId = await this.resolveOutlet(tenantId, branchId);
    const lines = await this.buildLines(items, tenantId, outletId);
    const taxRate = await resolveTaxRate(this.dataSource.manager, tenantId, outletId);
    const totals = computeTotals(lines.map((l) => l.total), dto.discount, taxRate);
    const method = String(dto.paymentMethod || 'cash').trim();
    const isCredit = /credit|on.?account/i.test(method);
    const isGateway = /paystack|monnify|online|card.?link|gateway/i.test(method);

    let customer: Customer | null = null;
    if (dto.customerId) {
      customer = await this.dataSource.getRepository(Customer).findOne({ where: { id: dto.customerId, tenantId } });
      if (!customer) throw new NotFoundException('Customer not found for this business');
    }
    if (isCredit && status === 'completed') {
      if (!customer) throw new BadRequestException('Select a customer to sell on credit');
      const nextBalance = roundMoney(Number(customer.balance || 0) + totals.total);
      if (nextBalance > Number(customer.creditLimit || 0)) {
        throw new BadRequestException(
          `${customer.name || 'This customer'} would exceed their credit limit of ${Number(customer.creditLimit || 0)}`,
        );
      }
    }

    // Gateway payments must be verified with the provider before the sale is
    // recorded, and the amount paid must match the server-computed total.
    let paymentReference = dto.paymentReference?.trim();
    if (isGateway && status === 'completed') {
      if (!paymentReference) throw new BadRequestException('A payment reference is required for card payments');
      const duplicate = await this.saleRepo.findOne({ where: { tenantId, paymentReference } as any });
      if (duplicate) throw new ConflictException('This payment has already been used for another sale');
      const payment = await this.paymentService.verifyTransaction(paymentReference).catch((err) => {
        throw new BadRequestException(`Could not verify the payment: ${err?.message || err}`);
      });
      if (payment.status !== 'success') throw new BadRequestException('The card payment has not been completed');
      if (Math.abs(Number(payment.amount) - totals.total) > 0.009) {
        throw new BadRequestException(
          `Amount paid (${payment.amount}) does not match the sale total (${totals.total})`,
        );
      }
    }

    const saleId = uuidv4();
    const receiptNumber = await this.nextReceiptNumber(tenantId);

    const sale = this.saleRepo.create({
      id: saleId,
      tenantId,
      branchId: outletId,
      receiptNumber,
      customerId: customer?.id,
      customerName: customer?.name || dto.customerName,
      subtotal: totals.subtotal,
      tax: totals.tax,
      discount: totals.discount,
      total: totals.total,
      paymentMethod: method,
      paymentReference,
      status,
      cashierId: userId,
      cashierName: dto.cashierName,
      notes: dto.notes,
      heldAt: status === 'held' ? new Date() : undefined,
    } as any) as unknown as Sale;

    await this.dataSource.transaction(async (manager) => {
      await manager.save(sale);
      await manager.save(
        lines.map((l) =>
          manager.create(SaleItem, {
            id: uuidv4(),
            tenantId,
            branchId: outletId,
            saleId,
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

      if (status !== 'held') {
        await this.applyStock(manager, lines, tenantId, outletId, saleId, 'stock_out', userId);
        await this.postCustomerEffects(manager, sale, customer, isCredit, userId);
      }
    });

    return this.findOne(saleId, tenantId);
  }

  /**
   * Credit sales go on the customer's ledger; every completed sale to a known
   * customer earns loyalty points (1 point per 100 of the total).
   */
  private async postCustomerEffects(
    manager: EntityManager,
    sale: Sale,
    customer: Customer | null,
    isCredit: boolean,
    userId?: string,
  ): Promise<void> {
    if (!customer) return;
    const fresh = await manager.findOne(Customer, { where: { id: customer.id }, lock: { mode: 'pessimistic_write' } });
    if (!fresh) return;
    const total = Number(sale.total || 0);
    if (isCredit) {
      fresh.balance = roundMoney(Number(fresh.balance || 0) + total);
      await manager.save(
        manager.create(CustomerLedger, {
          id: uuidv4(),
          tenantId: sale.tenantId,
          customerId: fresh.id,
          type: 'sale',
          amount: total,
          balanceAfter: fresh.balance,
          reason: `Credit sale ${sale.receiptNumber}`,
          reference: sale.receiptNumber,
          createdBy: userId,
        }),
      );
    }
    fresh.loyaltyPoints = Number(fresh.loyaltyPoints || 0) + Math.floor(total / 100);
    await manager.save(fresh);
  }

  /** Undo credit and loyalty effects when a sale is refunded or returned. */
  private async reverseCustomerEffects(manager: EntityManager, sale: Sale, userId?: string): Promise<void> {
    if (!sale.customerId || sale.status === 'held') return;
    const customer = await manager.findOne(Customer, { where: { id: sale.customerId }, lock: { mode: 'pessimistic_write' } });
    if (!customer) return;
    const total = Number(sale.total || 0);
    if (/credit|on.?account/i.test(sale.paymentMethod || '')) {
      customer.balance = roundMoney(Number(customer.balance || 0) - total);
      await manager.save(
        manager.create(CustomerLedger, {
          id: uuidv4(),
          tenantId: sale.tenantId,
          customerId: customer.id,
          type: 'refund',
          amount: -total,
          balanceAfter: customer.balance,
          reason: `Reversal of credit sale ${sale.receiptNumber}`,
          reference: sale.receiptNumber,
          createdBy: userId,
        }),
      );
    }
    customer.loyaltyPoints = Math.max(0, Number(customer.loyaltyPoints || 0) - Math.floor(total / 100));
    await manager.save(customer);
  }

  /** The outlet a sale belongs to: the selected one, or the business's primary outlet. */
  private async resolveOutlet(tenantId: string, branchId?: string): Promise<string> {
    const branches = this.dataSource.getRepository(Branch);
    if (branchId) {
      const branch = await branches.findOne({ where: { id: branchId, tenantId } });
      if (!branch) throw new BadRequestException('Outlet does not belong to this business');
      return branch.id;
    }
    const primary = (await branches.findOne({ where: { tenantId, isPrimary: true } as any }))
      || (await branches.findOne({ where: { tenantId }, order: { createdAt: 'ASC' } as any }));
    if (!primary) throw new BadRequestException('Create an outlet before recording sales');
    return primary.id;
  }

  async findAll(query: PosQueryDto = {}, tenantId?: string): Promise<any> {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const where: any = { tenantId };

    if (query.branchId) where.branchId = query.branchId;
    if (query.status) where.status = query.status;
    if (query.from && query.to) where.createdAt = Between(new Date(query.from), rangeEnd(query.to));
    else if (query.from) where.createdAt = MoreThanOrEqual(new Date(query.from));
    else if (query.to) where.createdAt = LessThanOrEqual(rangeEnd(query.to));

    const [items, total] = await this.saleRepo.findAndCount({
      where,
      skip: (page - 1) * limit,
      take: limit,
      order: { createdAt: 'DESC' },
    });

    const saleItems = items.length
      ? await this.saleItemRepo.find({ where: { tenantId, saleId: In(items.map((sale) => sale.id)) } })
      : [];
    const itemsBySale = new Map<string, SaleItem[]>();
    for (const item of saleItems) {
      const current = itemsBySale.get(item.saleId || '') || [];
      current.push(item);
      itemsBySale.set(item.saleId || '', current);
    }
    return {
      items: items.map((sale) => ({ ...sale, items: itemsBySale.get(sale.id) || [] })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  async findOne(id: string, tenantId?: string): Promise<any> {
    const sale = await this.saleRepo.findOne({ where: { id, tenantId } as any });
    if (!sale) throw new NotFoundException(`Sale ${id} not found`);

    const items = await this.saleItemRepo.find({ where: { saleId: id } });
    return { ...sale, items };
  }

  async update(id: string, dto: UpdatePosDto, tenantId?: string): Promise<Sale> {
    const sale = await this.findSaleOrFail(id, tenantId);
    if (['refunded', 'returned'].includes(sale.status)) {
      throw new ConflictException(`Cannot edit a ${sale.status} sale`);
    }

    // Money fields are fixed once a sale is recorded; corrections go through
    // refunds/returns so stock and the books stay consistent.
    const editable = ['customerName', 'notes', 'cashierName'];
    for (const key of editable) {
      if ((dto as any)[key] !== undefined) (sale as any)[key] = (dto as any)[key];
    }

    return this.saleRepo.save(sale);
  }

  async remove(id: string, tenantId?: string): Promise<void> {
    const sale = await this.findSaleOrFail(id, tenantId);
    if (sale.status !== 'held') {
      throw new ConflictException('Only held sales can be deleted; refund or return a completed sale instead');
    }
    await this.dataSource.transaction(async (manager) => {
      await manager.delete(SaleItem, { saleId: sale.id });
      await manager.remove(Sale, sale);
    });
  }

  async listHeld(query: PosQueryDto = {}, tenantId?: string): Promise<any> {
    return this.saleRepo.find({
      where: { status: 'held', tenantId } as any,
      order: { createdAt: 'DESC' },
    });
  }

  async hold(id: string, _dto: any = {}, tenantId?: string): Promise<any> {
    const sale = await this.findSaleOrFail(id, tenantId);
    if (sale.status === 'held') return { record: sale };
    if (sale.status !== 'active' && sale.status !== 'completed') {
      throw new ConflictException(`Cannot hold a ${sale.status} sale`);
    }

    sale.status = 'held';
    sale.heldAt = new Date();
    return { record: await this.saleRepo.save(sale) };
  }

  /** Resume a held sale: mark completed and move stock now. */
  async resume(id: string, _dto: any = {}, tenantId?: string, userId?: string): Promise<any> {
    const sale = await this.findSaleOrFail(id, tenantId);
    if (sale.status !== 'held') {
      throw new ConflictException(`Only held sales can be resumed (current: ${sale.status})`);
    }

    const items = await this.saleItemRepo.find({ where: { saleId: sale.id } });
    const lines: SaleLine[] = items.map((i) => ({
      productId: i.productId,
      productName: i.productName,
      sku: i.sku,
      quantity: Number(i.quantity || 0),
      unitPrice: Number(i.unitPrice || 0),
      discount: Number(i.discount || 0),
      total: Number(i.total || 0),
    }));

    await this.dataSource.transaction(async (manager) => {
      await this.applyStock(manager, lines, sale.tenantId!, sale.branchId, sale.id, 'stock_out', userId);
      sale.status = 'completed';
      sale.heldAt = undefined;
      await manager.save(sale);
    });

    return { record: sale };
  }

  /** Refund a completed sale and return the goods to stock. */
  async refund(id: string, dto: RefundPosDto = {}, tenantId?: string, userId?: string): Promise<any> {
    const sale = await this.findSaleOrFail(id, tenantId);
    if (sale.status === 'refunded') {
      throw new ConflictException('Sale has already been refunded');
    }
    if (sale.status === 'held') {
      throw new ConflictException('Cannot refund a held sale');
    }

    const items = await this.saleItemRepo.find({ where: { saleId: sale.id } });
    const restock = items
      .filter((i) => i.productId)
      .map((i) => ({
        productId: i.productId,
        productName: i.productName,
        sku: i.sku,
        quantity: Number(i.quantity || 0),
        unitPrice: Number(i.unitPrice || 0),
        discount: Number(i.discount || 0),
        total: Number(i.total || 0),
      }));

    await this.dataSource.transaction(async (manager) => {
      await this.applyStock(manager, restock, sale.tenantId!, sale.branchId, sale.id, 'stock_in', userId);
      await this.reverseCustomerEffects(manager, sale, userId);
      sale.status = 'refunded';
      sale.refundedAt = new Date();
      sale.notes = dto.reason ? `${sale.notes ? sale.notes + ' | ' : ''}Refund: ${dto.reason}` : sale.notes;
      await manager.save(sale);
    });

    return { record: sale, restockedItems: restock.length };
  }

  /** Return a sale (goods back, not necessarily money). */
  async returnSale(id: string, dto: RefundPosDto = {}, tenantId?: string, userId?: string): Promise<any> {
    const sale = await this.findSaleOrFail(id, tenantId);
    if (['returned', 'refunded'].includes(sale.status)) {
      throw new ConflictException(`Sale is already ${sale.status}`);
    }

    const items = await this.saleItemRepo.find({ where: { saleId: sale.id } });
    const restock = items
      .filter((i) => i.productId)
      .map((i) => ({
        productId: i.productId,
        productName: i.productName,
        sku: i.sku,
        quantity: Number(i.quantity || 0),
        unitPrice: Number(i.unitPrice || 0),
        discount: Number(i.discount || 0),
        total: Number(i.total || 0),
      }));

    await this.dataSource.transaction(async (manager) => {
      await this.applyStock(manager, restock, sale.tenantId!, sale.branchId, sale.id, 'stock_in', userId);
      await this.reverseCustomerEffects(manager, sale, userId);
      sale.status = 'returned';
      await manager.save(sale);
    });

    return { record: sale, restockedItems: restock.length };
  }

  // ─── Reporting ────────────────────────────────────────────────────────

  async todaySummary(tenantId?: string, branchId?: string): Promise<any> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');

    const settings = await this.dataSource.getRepository(BusinessSettings).findOne({ where: { tenantId } });
    const { start, end, date } = dayBounds(new Date(), settings?.timezone || 'Africa/Lagos');

    const sales = await this.saleRepo.find({
      where: { tenantId, ...(branchId ? { branchId } : {}), createdAt: Between(start, end) } as any,
    });

    const completed = sales.filter((s) => s.status === 'completed' || s.status === 'active');
    const refunded = sales.filter((s) => s.status === 'refunded' || s.status === 'returned');
    const held = sales.filter((s) => s.status === 'held');

    const gross = completed.reduce((sum, s) => sum + Number(s.total || 0), 0);
    const refundedTotal = refunded.reduce((sum, s) => sum + Number(s.total || 0), 0);

    const byMethod: Record<string, { count: number; total: number }> = {};
    for (const sale of completed) {
      const method = sale.paymentMethod || 'unspecified';
      byMethod[method] = byMethod[method] || { count: 0, total: 0 };
      byMethod[method].count += 1;
      byMethod[method].total = this.round(byMethod[method].total + Number(sale.total || 0));
    }

    const saleIds = completed.map((s) => s.id);
    const items = saleIds.length
      ? await this.saleItemRepo
          .createQueryBuilder('item')
          .where('item.saleId IN (:...saleIds)', { saleIds })
          .getMany()
      : [];

    const topItems = Object.values(
      items.reduce<Record<string, { productId?: string; productName?: string; quantity: number; total: number }>>(
        (acc, item) => {
          const key = item.productId || item.productName || 'unknown';
          acc[key] = acc[key] || {
            productId: item.productId,
            productName: item.productName,
            quantity: 0,
            total: 0,
          };
          acc[key].quantity += Number(item.quantity || 0);
          acc[key].total = this.round(acc[key].total + Number(item.total || 0));
          return acc;
        },
        {},
      ),
    )
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 5);

    const cashTotal = byMethod['cash']?.total || 0;

    return {
      date,
      salesCount: completed.length,
      heldCount: held.length,
      refundedCount: refunded.length,
      grossTotal: this.round(gross),
      refundedTotal: this.round(refundedTotal),
      netTotal: this.round(gross - refundedTotal),
      cashTotal: this.round(cashTotal),
      averageSaleValue: completed.length ? this.round(gross / completed.length) : 0,
      paymentBreakdown: byMethod,
      topItems,
      generatedAt: new Date().toISOString(),
    };
  }

  /**
   * Reconcile the cash drawer against today's cash sales.
   */
  async reconcileDrawer(dto: { countedCash?: number; notes?: string }, tenantId?: string, branchId?: string): Promise<any> {
    const summary = await this.todaySummary(tenantId, branchId);
    const counted = Number(dto?.countedCash || 0);
    const expected = summary.cashTotal;
    return {
      expectedCash: expected,
      countedCash: this.round(counted),
      variance: this.round(counted - expected),
      salesCount: summary.salesCount,
      notes: dto?.notes,
      reconciledAt: new Date().toISOString(),
    };
  }

  // ─── Helpers ──────────────────────────────────────────────────────────

  private async findSaleOrFail(id: string, tenantId?: string): Promise<Sale> {
    const sale = await this.saleRepo.findOne({ where: { id, tenantId } as any });
    if (!sale) throw new NotFoundException(`Sale ${id} not found`);
    return sale;
  }

  private async buildLines(
    items: { productId: string; quantity: number; discount?: number }[],
    tenantId: string,
    branchId?: string,
  ): Promise<SaleLine[]> {
    const ids = [...new Set(items.map((item) => item.productId))];
    const products = await this.productRepo.find({ where: { tenantId, id: In(ids) } as any });
    const byId = new Map(products.map((p) => [p.id, p]));
    const lines: SaleLine[] = [];

    for (const item of items) {
      const product = byId.get(item.productId);
      if (!product) throw new NotFoundException(`Product ${item.productId} not found for this business`);
      if (product.isActive === false) throw new ConflictException(`${product.name} is inactive and cannot be sold`);
      if (branchId && product.branchId && product.branchId !== branchId) {
        throw new BadRequestException(`${product.name} is not stocked at this outlet`);
      }
      const quantity = Number(item.quantity);
      if (!Number.isInteger(quantity) || quantity < 1) throw new BadRequestException(`Invalid quantity for ${product.name}`);
      if (product.stockQty < quantity) {
        throw new ConflictException(
          `Insufficient stock for ${product.name}. Available: ${product.stockQty}, requested: ${quantity}`,
        );
      }

      // Price always comes from the product record, never from the client.
      const unitPrice = roundMoney(Number(product.sellingPrice ?? 0));
      const discount = boundedLineDiscount(item.discount, unitPrice, quantity, product.name);
      lines.push({
        productId: product.id,
        productName: product.name,
        sku: product.sku,
        quantity,
        unitPrice,
        discount,
        total: roundMoney(unitPrice * quantity - discount),
      });
    }

    return lines;
  }

  /** Write the stock ledger and adjust product quantities atomically. */
  private async applyStock(
    manager: any,
    lines: SaleLine[],
    tenantId: string,
    branchId: string | undefined,
    saleId: string,
    type: 'stock_out' | 'stock_in',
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
          tenantId,
          productId: product.id,
          branchId,
          type,
          quantity: line.quantity,
          sellingPrice: line.unitPrice,
          saleId,
          userId,
          reference: type === 'stock_in' ? 'sale-refund' : 'sale',
        }),
      );
    }
  }

  private async nextReceiptNumber(tenantId: string): Promise<string> {
    const today = new Date();
    const stamp = today.toISOString().slice(0, 10).replace(/-/g, '');
    const count = await this.saleRepo.count({ where: { tenantId } });
    return `POS-${stamp}-${String(count + 1).padStart(5, '0')}`;
  }

  private round(value: number): number {
    return Math.round((Number(value) || 0) * 100) / 100;
  }
}
