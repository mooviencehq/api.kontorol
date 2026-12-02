import { Injectable, NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between, In } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { CashSession } from './entities';
import { Sale } from '../pos/entities';
import {
  CreateCashRegisterDto, OpenSessionDto, CloseSessionDto, ReconcileSessionDto, CashRegisterQueryDto,
} from './cash-register.dto';

@Injectable()
export class CashRegisterService {
  constructor(
    @InjectRepository(CashSession) private sessionRepo: Repository<CashSession>,
    @InjectRepository(Sale) private saleRepo: Repository<Sale>,
  ) {}

  async create(dto: CreateCashRegisterDto, tenantId?: string, branchId?: string, userId?: string): Promise<CashSession> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');

    const session = this.sessionRepo.create({
      id: uuidv4(),
      tenantId,
      branchId,
      openedBy: dto.openedBy || userId,
      openedByName: dto.openedByName,
      openingBalance: Number(dto.openingBalance || 0),
      status: 'active',
      notes: dto.notes,
      openedAt: new Date(),
    });

    return this.sessionRepo.save(session);
  }

  async open(dto: OpenSessionDto, tenantId?: string, branchId?: string, userId?: string): Promise<any> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');

    const current = await this.current(tenantId, branchId);
    if (current) {
      throw new ConflictException('A cash session is already open for this branch');
    }

    const session = await this.create(
      {
        openedBy: dto.openedBy || userId,
        openedByName: dto.openedByName,
        openingBalance: dto.openingBalance,
        notes: dto.notes,
      },
      tenantId,
      branchId,
      userId,
    );

    return { record: session };
  }

  async findAll(query: CashRegisterQueryDto = {}, tenantId?: string): Promise<any> {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;

    const qb = this.sessionRepo.createQueryBuilder('s').where('s.tenantId = :tenantId', { tenantId });
    if (query.status) qb.andWhere('s.status = :status', { status: query.status });
    const range = this.dateRange(query.from, query.to);
    if (range) qb.andWhere('s.openedAt BETWEEN :from AND :to', range);

    const [items, total] = await qb
      .orderBy('s.openedAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return { items, total, page, limit, totalPages: Math.ceil(total / limit) || 1 };
  }

  async current(tenantId?: string, branchId?: string): Promise<any> {
    const session = await this.sessionRepo.findOne({
      where: { tenantId, ...(branchId ? { branchId } : {}), status: 'active' } as any,
      order: { openedAt: 'DESC' },
    });
    if (!session) return null;

    const summary = await this.sessionSummary(session);
    return { ...session, ...summary };
  }

  async close(id: string, dto: CloseSessionDto, tenantId?: string, userId?: string): Promise<any> {
    const session = await this.findOrFail(id, tenantId);
    if (session.status !== 'active') {
      throw new ConflictException(`Session is already ${session.status}`);
    }

    const summary = await this.sessionSummary(session);
    const closing = this.round(Number(dto.closingBalance || 0));
    const variance = this.round(closing - summary.expectedBalance);

    session.closingBalance = closing;
    session.expectedBalance = summary.expectedBalance;
    session.variance = variance;
    session.status = 'closed';
    session.closedAt = new Date();
    if (dto.notes) session.notes = `${session.notes ? session.notes + ' | ' : ''}${dto.notes}`;

    await this.sessionRepo.save(session);

    return {
      record: session,
      ...summary,
      closingBalance: closing,
      variance,
    };
  }

  async reconcile(id: string, dto: ReconcileSessionDto, tenantId?: string, userId?: string): Promise<any> {
    const session = await this.findOrFail(id, tenantId);
    const summary = await this.sessionSummary(session);

    const counted = this.round(Number(dto.countedCash || 0));
    const variance = this.round(counted - summary.expectedBalance);

    session.expectedBalance = summary.expectedBalance;
    session.variance = variance;
    if (dto.notes) session.notes = `${session.notes ? session.notes + ' | ' : ''}${dto.notes}`;

    await this.sessionRepo.save(session);

    return {
      record: session,
      expectedBalance: summary.expectedBalance,
      countedCash: counted,
      variance,
      salesCount: summary.salesCount,
      cashSalesTotal: summary.cashSalesTotal,
    };
  }

  async findOne(id: string, tenantId?: string): Promise<any> {
    const session = await this.findOrFail(id, tenantId);
    const summary = await this.sessionSummary(session);
    return { ...session, ...summary };
  }

  async update(id: string, dto: any, tenantId?: string): Promise<CashSession> {
    const session = await this.findOrFail(id, tenantId);
    if (session.status !== 'active') {
      throw new ConflictException('Cannot edit a closed session');
    }
    if (dto.openedByName !== undefined) session.openedByName = dto.openedByName;
    if (dto.openingBalance !== undefined) session.openingBalance = Number(dto.openingBalance);
    if (dto.notes !== undefined) session.notes = dto.notes;
    return this.sessionRepo.save(session);
  }

  async remove(id: string, tenantId?: string): Promise<void> {
    const session = await this.findOrFail(id, tenantId);
    await this.sessionRepo.remove(session);
  }

  // ─── Helpers ──────────────────────────────────────────────────────────

  private async findOrFail(id: string, tenantId?: string): Promise<CashSession> {
    const session = await this.sessionRepo.findOne({ where: { id, tenantId } as any });
    if (!session) throw new NotFoundException(`Cash session ${id} not found`);
    return session;
  }

  private async sessionSummary(session: CashSession): Promise<any> {
    const start = session.openedAt || session.createdAt;
    const end = session.closedAt || new Date();

    const sales = await this.saleRepo.find({
      where: { tenantId: session.tenantId, branchId: session.branchId, createdAt: Between(start, end) } as any,
    });

    const completed = sales.filter((s) => s.status === 'completed' || s.status === 'active');
    const cashSales = completed.filter((s) => (s.paymentMethod || '').toLowerCase() === 'cash');
    const cashSalesTotal = cashSales.reduce((sum, s) => sum + Number(s.total || 0), 0);

    const expectedBalance = this.round(Number(session.openingBalance || 0) + cashSalesTotal);

    return {
      salesCount: completed.length,
      cashSalesCount: cashSales.length,
      cashSalesTotal: this.round(cashSalesTotal),
      expectedBalance,
    };
  }

  private dateRange(from?: string, to?: string): { from: Date; to: Date } | null {
    if (!from && !to) return null;
    return { from: from ? new Date(from) : new Date(0), to: to ? new Date(to) : new Date() };
  }

  private round(value: number): number {
    return Math.round((Number(value) || 0) * 100) / 100;
  }
}
