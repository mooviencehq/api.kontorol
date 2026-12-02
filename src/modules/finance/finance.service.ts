import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between, MoreThanOrEqual, LessThanOrEqual } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { Expense, Income } from './entities';
import { Sale } from '../pos/entities';
import {
  CreateFinanceDto, UpdateFinanceDto, FinanceQueryDto, FinanceReportQueryDto,
} from './finance.dto';

@Injectable()
export class FinanceService {
  constructor(
    @InjectRepository(Expense) private expenseRepo: Repository<Expense>,
    @InjectRepository(Income) private incomeRepo: Repository<Income>,
    @InjectRepository(Sale) private saleRepo: Repository<Sale>,
  ) {}

  async create(dto: CreateFinanceDto, tenantId?: string, branchId?: string, userId?: string): Promise<any> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    const type = dto.type || 'expense';
    const id = uuidv4();

    if (type === 'income') {
      const record = this.incomeRepo.create({
        id,
        tenantId,
        branchId,
        source: dto.source || dto.category || 'other',
        amount: Number(dto.amount),
        description: dto.description,
        date: dto.date ? new Date(dto.date) : new Date(),
        status: dto.status || 'active',
        createdBy: dto.createdBy || userId,
      });
      return { type, record: await this.incomeRepo.save(record) };
    }

    const record = this.expenseRepo.create({
      id,
      tenantId,
      branchId,
      category: dto.category || 'uncategorised',
      amount: Number(dto.amount),
      description: dto.description,
      date: dto.date ? new Date(dto.date) : new Date(),
      paymentMethod: dto.paymentMethod,
      status: dto.status || 'active',
      createdBy: dto.createdBy || userId,
    });
    return { type, record: await this.expenseRepo.save(record) };
  }

  async findAll(query: FinanceQueryDto = {}, tenantId?: string): Promise<any> {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const range = this.dateRange(query.from, query.to);
    const type = query.type;

    if (type === 'expense' || !type) {
      const qb = this.expenseRepo.createQueryBuilder('e').where('e.tenantId = :tenantId', { tenantId });
      if (query.category) qb.andWhere('e.category = :category', { category: query.category });
      if (query.status) qb.andWhere('e.status = :status', { status: query.status });
      if (range) qb.andWhere('e.date BETWEEN :from AND :to', range);
      const [items, total] = await qb.orderBy('e.date', 'DESC').skip((page - 1) * limit).take(limit).getManyAndCount();
      return { type: 'expense', items, total, page, limit, totalPages: Math.ceil(total / limit) || 1 };
    }

    const qb = this.incomeRepo.createQueryBuilder('i').where('i.tenantId = :tenantId', { tenantId });
    if (query.source) qb.andWhere('i.source = :source', { source: query.source });
    if (query.status) qb.andWhere('i.status = :status', { status: query.status });
    if (range) qb.andWhere('i.date BETWEEN :from AND :to', range);
    const [items, total] = await qb.orderBy('i.date', 'DESC').skip((page - 1) * limit).take(limit).getManyAndCount();
    return { type: 'income', items, total, page, limit, totalPages: Math.ceil(total / limit) || 1 };
  }

  async findOne(id: string, tenantId?: string, type?: string): Promise<any> {
    if (type === 'income') {
      const record = await this.incomeRepo.findOne({ where: { id, tenantId } as any });
      if (!record) throw new NotFoundException(`Income ${id} not found`);
      return { type: 'income', record };
    }
    if (type === 'expense') {
      const record = await this.expenseRepo.findOne({ where: { id, tenantId } as any });
      if (!record) throw new NotFoundException(`Expense ${id} not found`);
      return { type: 'expense', record };
    }

    const [expense, income] = await Promise.all([
      this.expenseRepo.findOne({ where: { id, tenantId } as any }),
      this.incomeRepo.findOne({ where: { id, tenantId } as any }),
    ]);
    if (expense) return { type: 'expense', record: expense };
    if (income) return { type: 'income', record: income };
    throw new NotFoundException(`Finance record ${id} not found`);
  }

  async update(id: string, dto: UpdateFinanceDto, tenantId?: string, type?: string): Promise<any> {
    const found = await this.findOne(id, tenantId, type);
    const record: any = found.record;

    for (const key of ['category', 'source', 'description', 'paymentMethod', 'status']) {
      if ((dto as any)[key] !== undefined) record[key] = (dto as any)[key];
    }
    if (dto.amount !== undefined) record.amount = Number(dto.amount);
    if (dto.date !== undefined) record.date = new Date(dto.date);

    const repo: any = found.type === 'income' ? this.incomeRepo : this.expenseRepo;
    return { type: found.type, record: await repo.save(record) };
  }

  async remove(id: string, tenantId?: string, type?: string): Promise<void> {
    const found = await this.findOne(id, tenantId, type);
    const repo: any = found.type === 'income' ? this.incomeRepo : this.expenseRepo;
    await repo.remove(found.record);
  }

  // ─── Reporting ────────────────────────────────────────────────────────

  async summary(query: FinanceReportQueryDto = {}, tenantId?: string): Promise<any> {
    const range = this.dateRange(query.from, query.to) || this.dateRange(
      new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10),
      new Date().toISOString().slice(0, 10),
    )!;

    const [expenseAgg, incomeAgg] = await Promise.all([
      this.expenseRepo
        .createQueryBuilder('e')
        .select('COALESCE(SUM(e.amount), 0)', 'total')
        .addSelect('COUNT(e.id)', 'count')
        .where('e.tenantId = :tenantId', { tenantId })
        .andWhere('e.date BETWEEN :from AND :to', range)
        .getRawOne(),
      this.incomeRepo
        .createQueryBuilder('i')
        .select('COALESCE(SUM(i.amount), 0)', 'total')
        .addSelect('COUNT(i.id)', 'count')
        .where('i.tenantId = :tenantId', { tenantId })
        .andWhere('i.date BETWEEN :from AND :to', range)
        .getRawOne(),
    ]);

    // Sales revenue is derived from completed POS sales in the same window.
    const salesAgg = await this.saleRepo
      .createQueryBuilder('s')
      .select('COALESCE(SUM(s.total), 0)', 'total')
      .addSelect('COUNT(s.id)', 'count')
      .where('s.tenantId = :tenantId', { tenantId })
      .andWhere('s.createdAt BETWEEN :from AND :to', { from: range.from, to: range.to })
      .andWhere("s.status IN ('completed', 'active')")
      .getRawOne();

    const totalIncome = this.round(Number(incomeAgg?.total || 0));
    const salesRevenue = this.round(Number(salesAgg?.total || 0));
    const totalExpenses = this.round(Number(expenseAgg?.total || 0));

    return {
      period: { from: range.from, to: range.to },
      recordedIncome: totalIncome,
      salesRevenue,
      totalIncome: this.round(totalIncome + salesRevenue),
      totalExpenses,
      netPosition: this.round(totalIncome + salesRevenue - totalExpenses),
      counts: {
        income: Number(incomeAgg?.count || 0),
        expenses: Number(expenseAgg?.count || 0),
        sales: Number(salesAgg?.count || 0),
      },
      generatedAt: new Date().toISOString(),
    };
  }

  async expensesByCategory(query: FinanceReportQueryDto = {}, tenantId?: string): Promise<any> {
    const range = this.dateRange(query.from, query.to);
    const qb = this.expenseRepo
      .createQueryBuilder('e')
      .select('e.category', 'category')
      .addSelect('COALESCE(SUM(e.amount), 0)', 'total')
      .addSelect('COUNT(e.id)', 'count')
      .where('e.tenantId = :tenantId', { tenantId })
      .groupBy('e.category')
      .orderBy('total', 'DESC');
    if (range) qb.andWhere('e.date BETWEEN :from AND :to', range);

    const rows = await qb.getRawMany();
    const data = rows.map((r) => ({
      category: r.category || 'uncategorised',
      total: this.round(Number(r.total || 0)),
      count: Number(r.count || 0),
    }));

    return {
      data,
      total: this.round(data.reduce((s, d) => s + d.total, 0)),
      generatedAt: new Date().toISOString(),
    };
  }

  async incomeBySource(query: FinanceReportQueryDto = {}, tenantId?: string): Promise<any> {
    const range = this.dateRange(query.from, query.to);
    const qb = this.incomeRepo
      .createQueryBuilder('i')
      .select('i.source', 'source')
      .addSelect('COALESCE(SUM(i.amount), 0)', 'total')
      .addSelect('COUNT(i.id)', 'count')
      .where('i.tenantId = :tenantId', { tenantId })
      .groupBy('i.source')
      .orderBy('total', 'DESC');
    if (range) qb.andWhere('i.date BETWEEN :from AND :to', range);

    const rows = await qb.getRawMany();
    const data = rows.map((r) => ({
      source: r.source || 'other',
      total: this.round(Number(r.total || 0)),
      count: Number(r.count || 0),
    }));

    return {
      data,
      total: this.round(data.reduce((s, d) => s + d.total, 0)),
      generatedAt: new Date().toISOString(),
    };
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
