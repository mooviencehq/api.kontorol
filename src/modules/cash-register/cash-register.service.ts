import { Injectable, NotFoundException, BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository, Between } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { CashMovement, CashSession } from './entities';
import { Sale } from '../pos/entities';
import { Branch } from '../../tenant/entities/tenant.entity';
import {
  CreateCashRegisterDto, OpenSessionDto, CloseSessionDto, ReconcileSessionDto, CashRegisterQueryDto, RecordCashMovementDto,
} from './cash-register.dto';

@Injectable()
export class CashRegisterService {
  constructor(
    @InjectRepository(CashSession) private sessionRepo: Repository<CashSession>,
    @InjectRepository(Sale) private saleRepo: Repository<Sale>,
    @InjectRepository(CashMovement) private movementRepo: Repository<CashMovement>,
    @InjectRepository(Branch) private branchRepo: Repository<Branch>,
    private readonly dataSource: DataSource,
  ) {}

  async create(dto: CreateCashRegisterDto, tenantId?: string, branchId?: string, userId?: string): Promise<CashSession> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    const outletId = await this.resolveBranch(tenantId, branchId, dto.branchId);

    const session = this.sessionRepo.create({
      id: uuidv4(),
      tenantId,
      branchId: outletId,
      openedBy: userId,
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
    const outletId = await this.resolveBranch(tenantId, branchId, dto.branchId);
    const current = await this.current(tenantId, outletId);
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
      outletId,
      userId,
    );

    return { record: session };
  }

  async findAll(query: CashRegisterQueryDto = {}, tenantId?: string, branchId?: string): Promise<any> {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;

    const qb = this.sessionRepo.createQueryBuilder('s').where('s.tenantId = :tenantId', { tenantId });
    if (branchId) qb.andWhere('s.branchId = :branchId', { branchId });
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

  async close(id: string, dto: CloseSessionDto, tenantId?: string, userId?: string, branchId?: string): Promise<any> {
    const session = await this.findOrFail(id, tenantId, branchId);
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

  async reconcile(id: string, dto: ReconcileSessionDto, tenantId?: string, userId?: string, branchId?: string): Promise<any> {
    const session = await this.findOrFail(id, tenantId, branchId);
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

  async findOne(id: string, tenantId?: string, branchId?: string): Promise<any> {
    const session = await this.findOrFail(id, tenantId, branchId);
    const summary = await this.sessionSummary(session);
    return { ...session, ...summary };
  }

  async update(id: string, dto: any, tenantId?: string, branchId?: string): Promise<CashSession> {
    const session = await this.findOrFail(id, tenantId, branchId);
    if (session.status !== 'active') {
      throw new ConflictException('Cannot edit a closed session');
    }
    if (dto.openedByName !== undefined) session.openedByName = dto.openedByName;
    if (dto.openingBalance !== undefined) session.openingBalance = Number(dto.openingBalance);
    if (dto.notes !== undefined) session.notes = dto.notes;
    return this.sessionRepo.save(session);
  }

  async remove(id: string, tenantId?: string, branchId?: string): Promise<void> {
    const session = await this.findOrFail(id, tenantId, branchId);
    await this.sessionRepo.remove(session);
  }

  async recordMovement(id: string, dto: RecordCashMovementDto, tenantId?: string, branchId?: string, userId?: string): Promise<any> {
    if (!tenantId || !userId) throw new ForbiddenException('Tenant and actor context are required');
    const amount = this.round(Number(dto.amount));
    if (!amount || amount <= 0) throw new BadRequestException('Movement amount must be positive');
    const reason = dto.reason.trim();
    if (!reason) throw new BadRequestException('A reason is required');
    return this.dataSource.transaction(async (manager) => {
      const session = await manager.findOne(CashSession, {
        where: { id, tenantId, ...(branchId ? { branchId } : {}) },
        lock: { mode: 'pessimistic_write' },
      });
      if (!session) throw new NotFoundException(`Cash session ${id} not found`);
      if (session.status !== 'active') throw new ConflictException('Cash movements can only be recorded on an open register');
      const summary = await this.sessionSummary(session, manager);
      if (dto.type === 'withdrawal' && amount > summary.expectedBalance) {
        throw new BadRequestException(`Withdrawal exceeds the expected available cash of ${summary.expectedBalance}`);
      }
      const movement = manager.create(CashMovement, {
        tenantId,
        branchId: session.branchId,
        sessionId: session.id,
        type: dto.type,
        amount,
        reason,
        actorId: userId,
      });
      const saved = await manager.save(movement);
      const updatedSummary = await this.sessionSummary(session, manager);
      return { movement: saved, reconciliation: updatedSummary };
    });
  }

  // ─── Helpers ──────────────────────────────────────────────────────────

  private async findOrFail(id: string, tenantId?: string, branchId?: string): Promise<CashSession> {
    const session = await this.sessionRepo.findOne({ where: { id, tenantId, ...(branchId ? { branchId } : {}) } as any });
    if (!session) throw new NotFoundException(`Cash session ${id} not found`);
    return session;
  }

  private async sessionSummary(session: CashSession, manager?: EntityManager): Promise<any> {
    const start = session.openedAt || session.createdAt;
    const end = session.closedAt || new Date();

    const salesRepo = manager ? manager.getRepository(Sale) : this.saleRepo;
    const movementRepo = manager ? manager.getRepository(CashMovement) : this.movementRepo;
    const [sales, movements] = await Promise.all([salesRepo.find({
      where: { tenantId: session.tenantId, branchId: session.branchId, createdAt: Between(start, end) } as any,
    }), movementRepo.find({ where: { tenantId: session.tenantId, sessionId: session.id } })]);

    const completed = sales.filter((s) => s.status === 'completed' || s.status === 'active');
    const cashSales = completed.filter((s) => (s.paymentMethod || '').toLowerCase() === 'cash');
    const cashSalesTotal = cashSales.reduce((sum, s) => sum + Number(s.total || 0), 0);
    const depositsTotal = movements.filter((movement) => movement.type === 'deposit').reduce((sum, movement) => sum + Number(movement.amount || 0), 0);
    const withdrawalsTotal = movements.filter((movement) => movement.type === 'withdrawal').reduce((sum, movement) => sum + Number(movement.amount || 0), 0);
    const expectedBalance = this.round(Number(session.openingBalance || 0) + cashSalesTotal + depositsTotal - withdrawalsTotal);

    return {
      salesCount: completed.length,
      cashSalesCount: cashSales.length,
      cashSalesTotal: this.round(cashSalesTotal),
      depositsTotal: this.round(depositsTotal),
      withdrawalsTotal: this.round(withdrawalsTotal),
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

  private async resolveBranch(tenantId: string, userBranchId?: string, requestedBranchId?: string): Promise<string> {
    if (userBranchId && requestedBranchId && userBranchId !== requestedBranchId) {
      throw new ForbiddenException('Branch context does not match the requested outlet');
    }
    const branchId = userBranchId || requestedBranchId;
    if (!branchId) throw new BadRequestException('Outlet context is required');
    const branch = await this.branchRepo.findOne({ where: { id: branchId, tenantId, active: true } });
    if (!branch) throw new BadRequestException('Outlet does not belong to this tenant or is inactive');
    return branchId;
  }
}
