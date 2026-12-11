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
  ) {}

  // ─── Sales ────────────────────────────────────────────────────────────

  /**
   * Record a sale. Stock is deducted immediately unless the sale is held
   * (held carts only reserve lines; stock moves when the sale is resumed).
   */
  async create(dto: CreatePosDto, tenantId?: string, branchId?: string, userId?: string): Promise<any> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');

    const status = dto.status || 'completed';
    const items = dto.items || [];
    let lines: SaleLine[] = [];

    if (items.length > 0) {
      lines = await this.buildLines(items, tenantId, branchId);
    }

    const subtotal = items.length > 0 ? this.round(lines.reduce((s, l) => s + l.total, 0)) : Number(dto.subtotal || 0);
    const tax = Number(dto.tax || 0);
    const discount = Number(dto.discount || 0);
    const total = items.length > 0 ? this.round(subtotal + tax - discount) : Number(dto.total || subtotal + tax - discount);

    const saleId = uuidv4();
    const receiptNumber = dto.receiptNumber || (await this.nextReceiptNumber(tenantId));

    const sale = this.saleRepo.create({
      id: saleId,
      tenantId,
      branchId,
      receiptNumber,
      customerId: dto.customerId,
      customerName: dto.customerName,
      subtotal,
      tax,
      discount,
      total,
      paymentMethod: dto.paymentMethod,
      status,
      cashierId: dto.cashierId || userId,
      cashierName: dto.cashierName,
      notes: dto.notes,
      heldAt: status === 'held' ? new Date() : undefined,
    });

    await this.dataSource.transaction(async (manager) => {
      await manager.save(sale);

      if (lines.length > 0) {
        await manager.save(
          lines.map((l) =>
            manager.create(SaleItem, {
              id: uuidv4(),
              tenantId,
              branchId,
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
      }

      if (status !== 'held') {
        await this.applyStock(manager, lines, tenantId, branchId, saleId, 'stock_out', userId);
      }
    });

    return this.findOne(saleId);
  }

  async findAll(query: PosQueryDto = {}, tenantId?: string): Promise<any> {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const where: any = { tenantId };

    if (query.branchId) where.branchId = query.branchId;
    if (query.status) where.status = query.status;
    if (query.from && query.to) where.createdAt = Between(new Date(query.from), new Date(query.to));
    else if (query.from) where.createdAt = MoreThanOrEqual(new Date(query.from));
    else if (query.to) where.createdAt = LessThanOrEqual(new Date(query.to));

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

    const editable = [
      'receiptNumber',
      'customerId',
      'customerName',
      'tax',
      'discount',
      'paymentMethod',
      'notes',
      'cashierId',
      'cashierName',
    ];
    for (const key of editable) {
      if ((dto as any)[key] !== undefined) (sale as any)[key] = (dto as any)[key];
    }

    if (dto.tax !== undefined || dto.discount !== undefined) {
      sale.total = this.round(
        Number(sale.subtotal || 0) + Number(sale.tax || 0) - Number(sale.discount || 0),
      );
    }

    return this.saleRepo.save(sale);
  }

  async remove(id: string, tenantId?: string): Promise<void> {
    const sale = await this.findSaleOrFail(id, tenantId);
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
      sale.status = 'returned';
      await manager.save(sale);
    });

    return { record: sale, restockedItems: restock.length };
  }

  // ─── Reporting ────────────────────────────────────────────────────────

  async todaySummary(tenantId?: string, branchId?: string): Promise<any> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');

    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);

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
      date: start.toISOString().slice(0, 10),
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
    items: { productId: string; quantity: number; unitPrice?: number; discount?: number; productName?: string; sku?: string }[],
    tenantId: string,
    branchId?: string,
  ): Promise<SaleLine[]> {
    const products = await this.productRepo.find({
      where: { tenantId, ...(branchId ? { branchId } : {}) } as any,
    });
    const byId = new Map(products.map((p) => [p.id, p]));
    const lines: SaleLine[] = [];

    for (const item of items) {
      const product = byId.get(item.productId);
      if (!product) {
        throw new NotFoundException(`Product ${item.productId} not found for this tenant/branch`);
      }
      if (product.stockQty < item.quantity) {
        throw new ConflictException(
          `Insufficient stock for ${product.name}. Available: ${product.stockQty}, requested: ${item.quantity}`,
        );
      }

      const unitPrice = Number(item.unitPrice ?? product.sellingPrice ?? 0);
      const discount = Number(item.discount || 0);
      lines.push({
        productId: product.id,
        productName: product.name || item.productName,
        sku: product.sku || item.sku,
        quantity: item.quantity,
        unitPrice,
        discount,
        total: this.round(unitPrice * item.quantity - discount),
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
