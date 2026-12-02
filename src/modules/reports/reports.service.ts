import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between, MoreThanOrEqual, LessThanOrEqual } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { ReportSnapshot } from './entities';
import { Product } from '../product/entities/product.entity';
import { Sale, SaleItem } from '../pos/entities';
import { Expense } from '../finance/entities';
import { In } from 'typeorm';

@Injectable()
export class ReportsService {
  constructor(
    @InjectRepository(ReportSnapshot) private snapshotRepo: Repository<ReportSnapshot>,
    @InjectRepository(Product) private productRepo: Repository<Product>,
    @InjectRepository(Sale) private saleRepo: Repository<Sale>,
    @InjectRepository(SaleItem) private saleItemRepo: Repository<SaleItem>,
    @InjectRepository(Expense) private expenseRepo: Repository<Expense>,
  ) {}

  // ─── Snapshot CRUD ────────────────────────────────────────────────────

  async create(dto: any, tenantId?: string, branchId?: string): Promise<ReportSnapshot> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    const rec = this.snapshotRepo.create({ id: uuidv4(), tenantId, branchId, ...dto } as any);
    return this.snapshotRepo.save(rec as any);
  }

  async findAll(query: any = {}, tenantId?: string): Promise<any> {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const where: any = { tenantId };
    if (query.branchId) where.branchId = query.branchId;
    if (query.status) where.status = query.status;
    if (query.type) where.type = query.type;

    const [items, total] = await this.snapshotRepo.findAndCount({
      where,
      skip: (page - 1) * limit,
      take: limit,
      order: { createdAt: 'DESC' } as any,
    });
    return { items, total, page, limit, totalPages: Math.ceil(total / limit) || 1 };
  }

  async findOne(id: string, tenantId?: string): Promise<ReportSnapshot> {
    const rec = await this.snapshotRepo.findOne({ where: { id, tenantId } as any });
    if (!rec) throw new NotFoundException(`Report ${id} not found`);
    return rec;
  }

  async update(id: string, dto: any, tenantId?: string): Promise<ReportSnapshot> {
    const rec = await this.findOne(id, tenantId);
    Object.assign(rec, dto);
    return this.snapshotRepo.save(rec);
  }

  async remove(id: string, tenantId?: string): Promise<void> {
    const rec = await this.findOne(id, tenantId);
    await this.snapshotRepo.remove(rec);
  }

  // ─── Aggregates ──────────────────────────────────────────────────────

  async salesSummary(query: any = {}, tenantId?: string): Promise<any> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    const range = this.dateRange(query.from, query.to);

    const qb = this.saleRepo.createQueryBuilder('s').where('s.tenantId = :tenantId', { tenantId });
    if (range) qb.andWhere('s.createdAt BETWEEN :from AND :to', range);

    const agg = await qb
      .select('COUNT(s.id)', 'count')
      .addSelect("COALESCE(SUM(CASE WHEN s.status IN ('completed','active') THEN s.total ELSE 0 END), 0)", 'totalRevenue')
      .addSelect("COALESCE(SUM(CASE WHEN s.status IN ('completed','active') THEN s.tax ELSE 0 END), 0)", 'totalTax')
      .addSelect("COALESCE(SUM(CASE WHEN s.status IN ('completed','active') THEN s.discount ELSE 0 END), 0)", 'totalDiscount')
      .addSelect("COALESCE(SUM(CASE WHEN s.status IN ('completed','active') THEN s.subtotal ELSE 0 END), 0)", 'subtotal')
      .addSelect("COUNT(CASE WHEN s.status = 'refunded' THEN 1 END)", 'refundedCount')
      .addSelect("COUNT(CASE WHEN s.status = 'cancelled' THEN 1 END)", 'cancelledCount')
      .getRawOne();

    // by payment method
    const pmQb = this.saleRepo.createQueryBuilder('s').where('s.tenantId = :tenantId', { tenantId });
    if (range) pmQb.andWhere('s.createdAt BETWEEN :from AND :to', range);
    const byPayment = await pmQb
      .select('s.paymentMethod', 'method')
      .addSelect("COALESCE(SUM(CASE WHEN s.status IN ('completed','active') THEN s.total ELSE 0 END), 0)", 'total')
      .addSelect('COUNT(s.id)', 'count')
      .groupBy('s.paymentMethod')
      .getRawMany();

    return {
      period: range ? { from: range.from, to: range.to } : null,
      count: Number(agg?.count || 0),
      revenue: this.round(Number(agg?.totalRevenue || 0)),
      tax: this.round(Number(agg?.totalTax || 0)),
      discount: this.round(Number(agg?.totalDiscount || 0)),
      subtotal: this.round(Number(agg?.subtotal || 0)),
      refundedCount: Number(agg?.refundedCount || 0),
      cancelledCount: Number(agg?.cancelledCount || 0),
      byPaymentMethod: byPayment.map((r) => ({
        method: r.method || 'unspecified',
        total: this.round(Number(r.total || 0)),
        count: Number(r.count || 0),
      })),
      generatedAt: new Date().toISOString(),
    };
  }

  async inventoryValuation(query: any = {}, tenantId?: string): Promise<any> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');

    const products = await this.productRepo.find({ where: { tenantId } as any });
    let costValue = 0;
    let retailValue = 0;
    let units = 0;
    for (const p of products) {
      const qty = Number(p.stockQty || 0);
      units += qty;
      costValue += qty * Number(p.costPrice || 0);
      retailValue += qty * Number(p.sellingPrice || 0);
    }

    const byCategoryRows = await this.productRepo
      .createQueryBuilder('p')
      .select('p.categoryId', 'categoryId')
      .addSelect('COUNT(p.id)', 'count')
      .addSelect('COALESCE(SUM(p.stockQty), 0)', 'units')
      .addSelect('COALESCE(SUM(p.stockQty * p.costPrice), 0)', 'costValue')
      .where('p.tenantId = :tenantId', { tenantId })
      .groupBy('p.categoryId')
      .getRawMany();

    return {
      productCount: products.length,
      totalUnits: units,
      costValue: this.round(costValue),
      retailValue: this.round(retailValue),
      potentialProfit: this.round(retailValue - costValue),
      byCategory: byCategoryRows.map((r) => ({
        categoryId: r.categoryId,
        count: Number(r.count || 0),
        units: Number(r.units || 0),
        costValue: this.round(Number(r.costValue || 0)),
      })),
      generatedAt: new Date().toISOString(),
    };
  }

  async topProducts(query: any = {}, tenantId?: string): Promise<any> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');

    const limit = Number(query.limit) || 10;
    const range = this.dateRange(query.from, query.to);

    const qb = this.saleItemRepo
      .createQueryBuilder('si')
      .select('si.productId', 'productId')
      .addSelect('si.productName', 'productName')
      .addSelect('si.sku', 'sku')
      .addSelect('COALESCE(SUM(si.quantity), 0)', 'quantity')
      .addSelect('COALESCE(SUM(si.total), 0)', 'revenue')
      .where('si.tenantId = :tenantId', { tenantId });
    if (range) qb.andWhere('si.createdAt BETWEEN :from AND :to', range);

    const rows = await qb
      .groupBy('si.productId')
      .addGroupBy('si.productName')
      .addGroupBy('si.sku')
      .orderBy('revenue', 'DESC')
      .limit(limit)
      .getRawMany();

    return {
      data: rows.map((r) => ({
        productId: r.productId,
        productName: r.productName,
        sku: r.sku,
        quantity: Number(r.quantity || 0),
        revenue: this.round(Number(r.revenue || 0)),
      })),
      generatedAt: new Date().toISOString(),
    };
  }

  async lowStock(query: any = {}, tenantId?: string): Promise<any> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');

    const items = await this.productRepo
      .createQueryBuilder('p')
      .where('p.tenantId = :tenantId', { tenantId })
      .andWhere('p.stockQty <= p.reorderPoint')
      .orderBy('p.stockQty', 'ASC')
      .getMany();

    return { items, total: items.length, generatedAt: new Date().toISOString() };
  }

  async taxReport(query: any = {}, tenantId?: string): Promise<any> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    const range = this.dateRange(query.from, query.to);

    const qb = this.saleRepo.createQueryBuilder('s').where('s.tenantId = :tenantId', { tenantId });
    if (range) qb.andWhere('s.createdAt BETWEEN :from AND :to', range);

    const agg = await qb
      .select('COUNT(s.id)', 'count')
      .addSelect("COALESCE(SUM(CASE WHEN s.status IN ('completed','active') THEN s.tax ELSE 0 END), 0)", 'taxCollected')
      .addSelect("COALESCE(SUM(CASE WHEN s.status IN ('completed','active') THEN s.total ELSE 0 END), 0)", 'taxableRevenue')
      .getRawOne();

    // by month
    const monthQb = this.saleRepo.createQueryBuilder('s').where('s.tenantId = :tenantId', { tenantId });
    if (range) monthQb.andWhere('s.createdAt BETWEEN :from AND :to', range);
    const byMonth = await monthQb
      .select("TO_CHAR(s.createdAt, 'YYYY-MM')", 'month')
      .addSelect("COALESCE(SUM(CASE WHEN s.status IN ('completed','active') THEN s.tax ELSE 0 END), 0)", 'tax')
      .addSelect("COALESCE(SUM(CASE WHEN s.status IN ('completed','active') THEN s.total ELSE 0 END), 0)", 'revenue')
      .groupBy("TO_CHAR(s.createdAt, 'YYYY-MM')")
      .orderBy('month', 'ASC')
      .getRawMany();

    return {
      period: range ? { from: range.from, to: range.to } : null,
      salesCount: Number(agg?.count || 0),
      taxCollected: this.round(Number(agg?.taxCollected || 0)),
      taxableRevenue: this.round(Number(agg?.taxableRevenue || 0)),
      effectiveRate: Number(agg?.taxableRevenue) > 0
        ? this.round((Number(agg?.taxCollected || 0) / Number(agg?.taxableRevenue)) * 100)
        : 0,
      byMonth: byMonth.map((r) => ({
        month: r.month,
        tax: this.round(Number(r.tax || 0)),
        revenue: this.round(Number(r.revenue || 0)),
      })),
      generatedAt: new Date().toISOString(),
    };
  }

  async profitLoss(query: any = {}, tenantId?: string): Promise<any> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    const range = this.dateRange(query.from, query.to);

    const salesAgg = await this.aggregateSales(tenantId, range);
    const expenseAgg = await this.aggregateExpenses(tenantId, range);

    // COGS from sale items cost (approximate via product costPrice)
    const itemRows = await this.saleItemRepo
      .createQueryBuilder('si')
      .leftJoin(Product, 'p', 'p.id = si.productId')
      .select('COALESCE(SUM(si.quantity * COALESCE(p.costPrice, 0)), 0)', 'cogs')
      .addSelect('COALESCE(SUM(si.total), 0)', 'revenue')
      .where('si.tenantId = :tenantId', { tenantId })
      .andWhere(range ? 'si.createdAt BETWEEN :from AND :to' : '1=1', range || {})
      .getRawOne();

    const revenue = this.round(Number(itemRows?.revenue || salesAgg.revenue));
    const cogs = this.round(Number(itemRows?.cogs || 0));
    const grossProfit = this.round(revenue - cogs);
    const expenses = this.round(expenseAgg.total);
    const netProfit = this.round(grossProfit - expenses);

    return {
      period: range ? { from: range.from, to: range.to } : null,
      revenue,
      cogs,
      grossProfit,
      grossMargin: revenue > 0 ? this.round((grossProfit / revenue) * 100) : 0,
      expenses,
      netProfit,
      netMargin: revenue > 0 ? this.round((netProfit / revenue) * 100) : 0,
      generatedAt: new Date().toISOString(),
    };
  }

  private async aggregateSales(tenantId: string, range: { from: Date; to: Date } | null) {
    const qb = this.saleRepo.createQueryBuilder('s').where('s.tenantId = :tenantId', { tenantId });
    if (range) qb.andWhere('s.createdAt BETWEEN :from AND :to', range);
    const agg = await qb
      .select("COALESCE(SUM(CASE WHEN s.status IN ('completed','active') THEN s.total ELSE 0 END), 0)", 'revenue')
      .getRawOne();
    return { revenue: Number(agg?.revenue || 0) };
  }

  private async aggregateExpenses(tenantId: string, range: { from: Date; to: Date } | null) {
    const qb = this.expenseRepo.createQueryBuilder('e').where('e.tenantId = :tenantId', { tenantId });
    if (range) qb.andWhere('e.date BETWEEN :from AND :to', range);
    const agg = await qb.select('COALESCE(SUM(e.amount), 0)', 'total').getRawOne();
    return { total: Number(agg?.total || 0) };
  }

  private dateRange(from?: string, to?: string): { from: Date; to: Date } | null {
    if (!from && !to) return null;
    return {
      from: from ? new Date(from) : new Date(0),
      to: to ? new Date(to) : new Date(),
    };
  }

  private round(value: number): number {
    return Math.round((Number(value) || 0) * 100) / 100;
  }
}
