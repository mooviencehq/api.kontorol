import { rangeEnd } from '../../common/dates';
import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between, MoreThanOrEqual, LessThanOrEqual, In } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { DashboardWidget } from './entities';
import { Product } from '../product/entities/product.entity';
import { Sale, SaleItem } from '../pos/entities';
import { Order } from '../orders/entities';
import { Customer } from '../customers/entities';

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(DashboardWidget) private widgetRepo: Repository<DashboardWidget>,
    @InjectRepository(Product) private productRepo: Repository<Product>,
    @InjectRepository(Sale) private saleRepo: Repository<Sale>,
    @InjectRepository(SaleItem) private saleItemRepo: Repository<SaleItem>,
    @InjectRepository(Order) private orderRepo: Repository<Order>,
    @InjectRepository(Customer) private customerRepo: Repository<Customer>,
  ) {}

  // ─── Widget CRUD ─────────────────────────────────────────────────────

  async create(dto: any, tenantId?: string, branchId?: string): Promise<DashboardWidget> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    const rec = this.widgetRepo.create({ id: uuidv4(), tenantId, branchId, ...dto } as any);
    return this.widgetRepo.save(rec as any);
  }

  async findAll(query: any = {}, tenantId?: string): Promise<any> {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const where: any = { tenantId };
    if (query.branchId) where.branchId = query.branchId;
    if (query.status) where.status = query.status;

    const [items, total] = await this.widgetRepo.findAndCount({
      where,
      skip: (page - 1) * limit,
      take: limit,
      order: { createdAt: 'DESC' } as any,
    });
    return { items, total, page, limit, totalPages: Math.ceil(total / limit) || 1 };
  }

  async findOne(id: string, tenantId?: string): Promise<DashboardWidget> {
    const rec = await this.widgetRepo.findOne({ where: { id, tenantId } as any });
    if (!rec) throw new NotFoundException(`Dashboard widget ${id} not found`);
    return rec;
  }

  async update(id: string, dto: any, tenantId?: string): Promise<DashboardWidget> {
    const rec = await this.findOne(id, tenantId);
    Object.assign(rec, dto);
    return this.widgetRepo.save(rec);
  }

  async remove(id: string, tenantId?: string): Promise<void> {
    const rec = await this.findOne(id, tenantId);
    await this.widgetRepo.remove(rec);
  }

  // ─── Aggregates ──────────────────────────────────────────────────────

  async overview(query: any = {}, tenantId?: string): Promise<any> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    const range = this.dateRange(query.from, query.to);

    const productCount = await this.productRepo.count({ where: { tenantId } as any });

    const lowStockCount = await this.productRepo
      .createQueryBuilder('p')
      .where('p.tenantId = :tenantId', { tenantId })
      .andWhere('p.stockQty <= p.reorderPoint')
      .getCount();

    const customerCount = await this.customerRepo.count({ where: { tenantId } as any });

    const salesQb = this.saleRepo.createQueryBuilder('s').where('s.tenantId = :tenantId', { tenantId });
    if (range) salesQb.andWhere('s.createdAt BETWEEN :from AND :to', range);
    const salesAgg = await salesQb
      .select('COUNT(s.id)', 'count')
      .addSelect("COALESCE(SUM(CASE WHEN s.status IN ('completed','active') THEN s.total ELSE 0 END), 0)", 'revenue')
      .getRawOne();

    const pendingOrders = await this.orderRepo.count({ where: { tenantId, status: 'pending' } as any });

    return {
      products: { total: productCount, lowStock: lowStockCount },
      customers: { total: customerCount },
      sales: { count: Number(salesAgg?.count || 0), revenue: this.round(Number(salesAgg?.revenue || 0)) },
      orders: { pending: pendingOrders },
      generatedAt: new Date().toISOString(),
    };
  }

  async salesChart(query: any = {}, tenantId?: string): Promise<any> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');

    const days = Number(query.days) || 7;
    const to = query.to ? rangeEnd(query.to) : new Date();
    const from = query.from ? new Date(query.from) : new Date(to.getTime() - days * 24 * 60 * 60 * 1000);

    const rows = await this.saleRepo
      .createQueryBuilder('s')
      .select("TO_CHAR(s.createdAt, 'YYYY-MM-DD')", 'date')
      .addSelect('COUNT(s.id)', 'count')
      .addSelect("COALESCE(SUM(CASE WHEN s.status IN ('completed','active') THEN s.total ELSE 0 END), 0)", 'total')
      .where('s.tenantId = :tenantId', { tenantId })
      .andWhere('s.createdAt BETWEEN :from AND :to', { from, to })
      .groupBy("TO_CHAR(s.createdAt, 'YYYY-MM-DD')")
      .orderBy('date', 'ASC')
      .getRawMany();

    const data = rows.map((r) => ({
      date: r.date,
      count: Number(r.count || 0),
      total: this.round(Number(r.total || 0)),
    }));

    return { from, to, data, generatedAt: new Date().toISOString() };
  }

  async topProducts(query: any = {}, tenantId?: string): Promise<any> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');

    const limit = Number(query.limit) || 10;
    const range = this.dateRange(query.from, query.to);

    const qb = this.saleItemRepo
      .createQueryBuilder('si')
      .select('si.productId', 'productId')
      .addSelect('si.productName', 'productName')
      .addSelect('COALESCE(SUM(si.quantity), 0)', 'quantity')
      .addSelect('COALESCE(SUM(si.total), 0)', 'revenue')
      .where('si.tenantId = :tenantId', { tenantId });
    if (range) qb.andWhere('si.createdAt BETWEEN :from AND :to', range);

    const rows = await qb
      .groupBy('si.productId')
      .addGroupBy('si.productName')
      .orderBy('revenue', 'DESC')
      .limit(limit)
      .getRawMany();

    const data = rows.map((r) => ({
      productId: r.productId,
      productName: r.productName,
      quantity: Number(r.quantity || 0),
      revenue: this.round(Number(r.revenue || 0)),
    }));

    return { data, generatedAt: new Date().toISOString() };
  }

  async lowStock(query: any = {}, tenantId?: string): Promise<any> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');

    const items = await this.productRepo
      .createQueryBuilder('p')
      .where('p.tenantId = :tenantId', { tenantId })
      .andWhere('p.stockQty <= p.reorderPoint')
      .orderBy('p.stockQty', 'ASC')
      .take(Number(query.limit) || 50)
      .getMany();

    return { items, total: items.length, generatedAt: new Date().toISOString() };
  }

  private dateRange(from?: string, to?: string): { from: Date; to: Date } | null {
    if (!from && !to) return null;
    return {
      from: from ? new Date(from) : new Date(0),
      to: to ? rangeEnd(to) : new Date(),
    };
  }

  private round(value: number): number {
    return Math.round((Number(value) || 0) * 100) / 100;
  }
}
