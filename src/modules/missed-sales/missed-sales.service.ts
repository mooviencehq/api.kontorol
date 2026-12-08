import { Injectable, NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, In, IsNull } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { MissedSale } from './entities';
import { Product } from '../product/entities/product.entity';
import { StockTransaction } from '../product/entities/stock-transaction.entity';
import { Order } from '../orders/entities';
import { CreateMissedSalesDto, UpdateMissedSalesDto } from './missed-sales.dto';

@Injectable()
export class MissedSalesService {
  constructor(
    @InjectRepository(MissedSale) private missedSaleRepo: Repository<MissedSale>,
    @InjectRepository(Product) private productRepo: Repository<Product>,
    @InjectRepository(Order) private orderRepo: Repository<Order>,
    private dataSource: DataSource,
  ) {}

  async create(dto: CreateMissedSalesDto, tenantId?: string, branchId?: string, userId?: string): Promise<MissedSale> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');

    if (dto.productId) {
      const product = await this.productRepo.findOne({ where: { id: dto.productId, tenantId } as any });
      if (!product) throw new NotFoundException(`Product ${dto.productId} not found`);
      if (!dto.productName) dto.productName = product.name;
    }

    const rec = this.missedSaleRepo.create({
      id: uuidv4(),
      tenantId,
      branchId,
      productId: dto.productId,
      productName: dto.productName,
      quantity: dto.quantity ?? 1,
      reason: dto.reason,
      matched: dto.matched ?? false,
      matchedOrderId: dto.matchedOrderId,
      notes: dto.notes,
      status: dto.status || 'active',
    } as any);
    return this.missedSaleRepo.save(rec as any);
  }

  async recordSearch(
    tenantId: string,
    branchId: string | undefined,
    searchTerm: string,
    missType: 'Not stocked' | 'Out of stock',
    product?: Product,
  ): Promise<void> {
    const term = searchTerm.trim().replace(/\s+/g, ' ').slice(0, 255).toLocaleLowerCase();
    if (!term) return;
    const branchFilter = branchId ? { branchId } : { branchId: IsNull() };
    const existing = await this.missedSaleRepo.findOne({
      where: { tenantId, ...branchFilter, searchTerm: term, missType, status: 'active' },
    });
    const now = new Date();
    if (existing) {
      existing.occurrenceCount = Number(existing.occurrenceCount || 0) + 1;
      existing.lastSearchedAt = now;
      if (product) {
        existing.productId = product.id;
        existing.productName = product.name;
      }
      await this.missedSaleRepo.save(existing);
      return;
    }

    await this.missedSaleRepo.save(this.missedSaleRepo.create({
      tenantId,
      branchId,
      searchTerm: term,
      missType,
      reason: missType,
      productId: product?.id,
      productName: product?.name,
      quantity: 1,
      occurrenceCount: 1,
      lastSearchedAt: now,
      matched: Boolean(product),
      status: 'active',
    }));
  }

  async resolveSearch(tenantId: string, branchId: string | undefined, searchTerm: string): Promise<void> {
    const term = searchTerm.trim().replace(/\s+/g, ' ').slice(0, 255).toLocaleLowerCase();
    if (!term) return;
    const branchFilter = branchId ? { branchId } : { branchId: IsNull() };
    await this.missedSaleRepo.update(
      { tenantId, ...branchFilter, searchTerm: term, status: 'active' },
      { status: 'resolved', matched: true },
    );
  }

  async resolveProductMisses(tenantId: string, branchId: string | undefined, product: Product): Promise<void> {
    const branchFilter = branchId ? { branchId } : { branchId: IsNull() };
    const searchTerm = product.name.trim().replace(/\s+/g, ' ').slice(0, 255).toLocaleLowerCase();
    const misses = await this.missedSaleRepo.find({
      where: [
        { tenantId, ...branchFilter, productId: product.id, status: 'active' },
        { tenantId, ...branchFilter, searchTerm, status: 'active' },
      ],
    });
    if (!misses.length) return;
    await this.missedSaleRepo.save(misses.map((miss) => ({
      ...miss,
      productId: product.id,
      productName: product.name,
      status: 'resolved',
      matched: true,
    })));
  }

  async findAll(query: any = {}, tenantId?: string): Promise<any> {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const where: any = { tenantId };
    if (query.branchId) where.branchId = query.branchId;
    if (query.status) where.status = query.status;
    if (query.productId) where.productId = query.productId;
    if (query.matched !== undefined) where.matched = query.matched === 'true' || query.matched === true;

    const [items, total] = await this.missedSaleRepo.findAndCount({
      where,
      skip: (page - 1) * limit,
      take: limit,
      order: { createdAt: 'DESC' } as any,
    });
    return { items, total, page, limit, totalPages: Math.ceil(total / limit) || 1 };
  }

  async findOne(id: string, tenantId?: string): Promise<MissedSale> {
    const rec = await this.missedSaleRepo.findOne({ where: { id, tenantId } as any });
    if (!rec) throw new NotFoundException(`Missed sale ${id} not found`);
    return rec;
  }

  async update(id: string, dto: UpdateMissedSalesDto, tenantId?: string): Promise<MissedSale> {
    const rec = await this.findOne(id, tenantId);
    const editable = ['productId', 'productName', 'quantity', 'reason', 'matched', 'matchedOrderId', 'notes', 'status'];
    for (const key of editable) {
      if ((dto as any)[key] !== undefined) (rec as any)[key] = (dto as any)[key];
    }
    return this.missedSaleRepo.save(rec as any);
  }

  async remove(id: string, tenantId?: string): Promise<void> {
    const rec = await this.findOne(id, tenantId);
    await this.missedSaleRepo.remove(rec);
  }

  async match(id: string, dto: any = {}, tenantId?: string, userId?: string): Promise<any> {
    const rec: any = await this.findOne(id, tenantId);
    if (rec.status === 'matched') {
      throw new ConflictException('Missed sale already matched');
    }

    if (dto.orderId) {
      const order = await this.orderRepo.findOne({ where: { id: dto.orderId, tenantId } as any });
      if (!order) throw new NotFoundException(`Order ${dto.orderId} not found`);
    }

    const restock = dto.restock === true;
    const quantity = Number(rec.quantity || 1);

    if (restock) {
      if (!rec.productId) throw new BadRequestException('Cannot restock without a product');
      await this.dataSource.transaction(async (manager) => {
        const product = await manager.findOne(Product, { where: { id: rec.productId, tenantId } as any });
        if (!product) throw new NotFoundException(`Product ${rec.productId} not found`);

        product.stockQty = Number(product.stockQty || 0) + quantity;
        await manager.save(product);

        await manager.save(
          manager.create(StockTransaction, {
            id: uuidv4(),
            tenantId,
            productId: product.id,
            branchId: rec.branchId,
            type: 'stock_in',
            quantity,
            costPrice: product.costPrice,
            sellingPrice: product.sellingPrice,
            userId,
            reference: `missed-sale:${rec.id}`,
            notes: dto.notes || rec.notes,
          }),
        );

        rec.status = 'matched';
        rec.matched = true;
        rec.matchedOrderId = dto.orderId || rec.matchedOrderId;
        if (dto.notes) rec.notes = dto.notes;
        await manager.save(rec);
      });
    } else {
      rec.status = 'matched';
      rec.matched = true;
      rec.matchedOrderId = dto.orderId || rec.matchedOrderId;
      if (dto.notes) rec.notes = dto.notes;
      await this.missedSaleRepo.save(rec);
    }

    return { record: rec, restocked: restock };
  }

  async stats(query: any = {}, tenantId?: string): Promise<any> {
    const summary = await this.missedSaleRepo
      .createQueryBuilder('m')
      .select('COALESCE(SUM(COALESCE(m.occurrenceCount, 1)), 0)', 'total')
      .addSelect('COALESCE(SUM(CASE WHEN m.matched = true THEN COALESCE(m.occurrenceCount, 1) ELSE 0 END), 0)', 'matched')
      .where('m.tenantId = :tenantId', { tenantId })
      .andWhere(query.branchId ? 'm.branchId = :branchId' : '1 = 1', query.branchId ? { branchId: query.branchId } : {})
      .getRawOne();
    const total = Number(summary?.total || 0);
    const matched = Number(summary?.matched || 0);
    const unmatched = total - matched;

    // by reason
    const rows = await this.missedSaleRepo
      .createQueryBuilder('m')
      .select('m.reason', 'reason')
      .addSelect('SUM(COALESCE(m.occurrenceCount, 1))', 'count')
      .where('m.tenantId = :tenantId', { tenantId })
      .andWhere(query.branchId ? 'm.branchId = :branchId' : '1 = 1', query.branchId ? { branchId: query.branchId } : {})
      .groupBy('m.reason')
      .getRawMany();
    const byReason = rows.map((r) => ({ reason: r.reason || 'unspecified', count: Number(r.count || 0) }));

    // top products
    const productRows = await this.missedSaleRepo
      .createQueryBuilder('m')
      .select('m.productId', 'productId')
      .addSelect('m.productName', 'productName')
      .addSelect('COALESCE(SUM(COALESCE(m.occurrenceCount, m.quantity, 1)), 0)', 'quantity')
      .addSelect('SUM(COALESCE(m.occurrenceCount, 1))', 'count')
      .where('m.tenantId = :tenantId', { tenantId })
      .andWhere(query.branchId ? 'm.branchId = :branchId' : '1 = 1', query.branchId ? { branchId: query.branchId } : {})
      .andWhere('m.productId IS NOT NULL')
      .groupBy('m.productId')
      .addGroupBy('m.productName')
      .orderBy('quantity', 'DESC')
      .limit(10)
      .getRawMany();
    const topProducts = productRows.map((r) => ({
      productId: r.productId,
      productName: r.productName,
      quantity: Number(r.quantity || 0),
      count: Number(r.count || 0),
    }));

    return {
      total,
      matched,
      unmatched,
      matchRate: total ? Math.round((matched / total) * 100) : 0,
      byReason,
      topProducts,
      generatedAt: new Date().toISOString(),
    };
  }
}
