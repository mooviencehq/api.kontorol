import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository, Between, MoreThanOrEqual, LessThanOrEqual } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import {
  BankReconciliationAudit, BankStatement, BankTransaction, Expense, Income,
  JournalEntry, JournalEntryLine, WalletWithdrawal,
} from './entities';
import { Tenant } from '../../tenant/entities/tenant.entity';
import { Sale } from '../pos/entities';
import {
  CreateBankStatementDto, CreateBankTransactionDto, CreateFinanceDto,
  CreateJournalEntryDto, FinanceQueryDto, FinanceReportQueryDto,
  MatchBankTransactionDto, UnmatchBankTransactionDto, UpdateFinanceDto,
  UpdateJournalEntryDto, CreateWalletWithdrawalDto, UpdateWalletWithdrawalDto,
} from './finance.dto';

@Injectable()
export class FinanceService {
  constructor(
    @InjectRepository(Expense) private expenseRepo: Repository<Expense>,
    @InjectRepository(Income) private incomeRepo: Repository<Income>,
    @InjectRepository(Sale) private saleRepo: Repository<Sale>,
    @InjectRepository(JournalEntry) private journalRepo: Repository<JournalEntry>,
    @InjectRepository(JournalEntryLine) private journalLineRepo: Repository<JournalEntryLine>,
    @InjectRepository(BankStatement) private bankStatementRepo: Repository<BankStatement>,
    @InjectRepository(BankTransaction) private bankTransactionRepo: Repository<BankTransaction>,
    @InjectRepository(BankReconciliationAudit) private reconciliationAuditRepo: Repository<BankReconciliationAudit>,
    @InjectRepository(WalletWithdrawal) private withdrawalRepo: Repository<WalletWithdrawal>,
    @InjectRepository(Tenant) private tenantRepo: Repository<Tenant>,
  ) {}

  async createJournalEntry(dto: CreateJournalEntryDto, tenantId?: string, branchId?: string, userId?: string) {
    this.requireTenant(tenantId);
    this.validateJournalLines(dto.lines, false);
    return this.journalRepo.manager.transaction(async (manager) => {
      const entries = manager.getRepository(JournalEntry);
      const lines = manager.getRepository(JournalEntryLine);
      const entry = await entries.save(entries.create({
        tenantId,
        branchId,
        entryDate: new Date(dto.entryDate),
        reference: dto.reference,
        memo: dto.memo,
        status: 'draft',
        createdBy: userId,
      }));
      await lines.save(dto.lines.map((line) => lines.create({
        tenantId,
        entryId: entry.id,
        accountCode: line.accountCode,
        accountName: line.accountName,
        memo: line.memo,
        debit: this.money(line.debit),
        credit: this.money(line.credit),
      })));
      return this.journalEntryWithLines(entry, tenantId, manager);
    });
  }

  async listJournalEntries(query: any = {}, tenantId?: string) {
    this.requireTenant(tenantId);
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const qb = this.journalRepo.createQueryBuilder('entry')
      .where('entry.tenantId = :tenantId', { tenantId });
    if (query.status) qb.andWhere('entry.status = :status', { status: query.status });
    const [items, total] = await qb.orderBy('entry.entryDate', 'DESC')
      .skip((page - 1) * limit).take(limit).getManyAndCount();
    const entries = await Promise.all(items.map((entry) => this.journalEntryWithLines(entry, tenantId)));
    return { items: entries, total, page, limit, totalPages: Math.ceil(total / limit) || 1 };
  }

  async getJournalEntry(id: string, tenantId?: string) {
    this.requireTenant(tenantId);
    const entry = await this.journalRepo.findOne({ where: { id, tenantId } });
    if (!entry) throw new NotFoundException(`Journal entry ${id} not found`);
    return this.journalEntryWithLines(entry, tenantId);
  }

  async updateJournalEntry(id: string, dto: UpdateJournalEntryDto, tenantId?: string) {
    this.requireTenant(tenantId);
    if (dto.lines) this.validateJournalLines(dto.lines, false);
    return this.journalRepo.manager.transaction(async (manager) => {
      const entries = manager.getRepository(JournalEntry);
      const lines = manager.getRepository(JournalEntryLine);
      const entry = await entries.findOne({
        where: { id, tenantId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!entry) throw new NotFoundException(`Journal entry ${id} not found`);
      if (entry.status !== 'draft') throw new BadRequestException('Posted journal entries are immutable');
      if (dto.entryDate !== undefined) entry.entryDate = new Date(dto.entryDate);
      if (dto.reference !== undefined) entry.reference = dto.reference;
      if (dto.memo !== undefined) entry.memo = dto.memo;
      await entries.save(entry);
      if (dto.lines) {
        await lines.delete({ entryId: entry.id, tenantId });
        await lines.save(dto.lines.map((line) => lines.create({
          tenantId,
          entryId: entry.id,
          accountCode: line.accountCode,
          accountName: line.accountName,
          memo: line.memo,
          debit: this.money(line.debit),
          credit: this.money(line.credit),
        })));
      }
      return this.journalEntryWithLines(entry, tenantId, manager);
    });
  }

  async postJournalEntry(id: string, tenantId?: string, userId?: string) {
    this.requireTenant(tenantId);
    return this.journalRepo.manager.transaction(async (manager) => {
      const entries = manager.getRepository(JournalEntry);
      const entry = await entries.findOne({
        where: { id, tenantId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!entry) throw new NotFoundException(`Journal entry ${id} not found`);
      if (entry.status !== 'draft') throw new BadRequestException('Only draft journal entries can be posted');
      const lines = await manager.getRepository(JournalEntryLine).find({ where: { entryId: id, tenantId } });
      this.validateJournalLines(lines, true);
      entry.status = 'posted';
      entry.postedAt = new Date();
      entry.postedBy = userId;
      await entries.save(entry);
      return this.journalEntryWithLines(entry, tenantId, manager);
    });
  }

  async removeJournalEntry(id: string, tenantId?: string): Promise<void> {
    this.requireTenant(tenantId);
    await this.journalRepo.manager.transaction(async (manager) => {
      const entries = manager.getRepository(JournalEntry);
      const entry = await entries.findOne({
        where: { id, tenantId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!entry) throw new NotFoundException(`Journal entry ${id} not found`);
      if (entry.status !== 'draft') throw new BadRequestException('Posted journal entries are immutable');
      await manager.getRepository(JournalEntryLine).delete({ entryId: id, tenantId });
      await entries.remove(entry);
    });
  }

  async createBankStatement(dto: CreateBankStatementDto, tenantId?: string, branchId?: string, userId?: string) {
    this.requireTenant(tenantId);
    const periodStart = this.dateKey(dto.periodStart);
    const periodEnd = this.dateKey(dto.periodEnd);
    if (periodStart > periodEnd) throw new BadRequestException('Statement period start must not be after its end');
    return this.bankStatementRepo.save(this.bankStatementRepo.create({
      tenantId,
      branchId,
      bankName: dto.bankName.trim(),
      accountName: dto.accountName.trim(),
      statementReference: dto.statementReference,
      periodStart,
      periodEnd,
      openingBalance: this.money(dto.openingBalance),
      closingBalance: this.money(dto.closingBalance),
      createdBy: userId,
    }));
  }

  async listBankStatements(tenantId?: string) {
    this.requireTenant(tenantId);
    return this.bankStatementRepo.find({ where: { tenantId }, order: { periodEnd: 'DESC' } });
  }

  async createBankTransaction(statementId: string, dto: CreateBankTransactionDto, tenantId?: string, userId?: string) {
    this.requireTenant(tenantId);
    const statement = await this.bankStatementRepo.findOne({ where: { id: statementId, tenantId } });
    if (!statement) throw new NotFoundException(`Bank statement ${statementId} not found`);
    const transactionDate = new Date(dto.transactionDate);
    const start = new Date(`${statement.periodStart}T00:00:00.000Z`);
    const end = new Date(`${statement.periodEnd}T23:59:59.999Z`);
    if (transactionDate < start || transactionDate > end) {
      throw new BadRequestException('Transaction date must fall within the statement period');
    }
    return this.bankTransactionRepo.manager.transaction(async (manager) => {
      const txRepo = manager.getRepository(BankTransaction);
      const auditRepo = manager.getRepository(BankReconciliationAudit);
      const transaction = await txRepo.save(txRepo.create({
        tenantId,
        statementId,
        branchId: statement.branchId,
        transactionDate,
        description: dto.description.trim(),
        amount: this.money(dto.amount),
        direction: dto.direction,
        reconciliationStatus: 'unmatched',
        externalReference: dto.externalReference,
      }));
      await auditRepo.save(auditRepo.create({
        tenantId,
        transactionId: transaction.id,
        fromStatus: 'new',
        toStatus: 'unmatched',
        note: 'Imported from bank statement',
        changedBy: userId,
      }));
      return transaction;
    });
  }

  async listBankTransactions(statementId: string, tenantId?: string) {
    this.requireTenant(tenantId);
    const statement = await this.bankStatementRepo.findOne({ where: { id: statementId, tenantId } });
    if (!statement) throw new NotFoundException(`Bank statement ${statementId} not found`);
    return this.bankTransactionRepo.find({
      where: { statementId, tenantId },
      order: { transactionDate: 'ASC', createdAt: 'ASC' },
    });
  }

  async reconcileBankTransaction(id: string, dto: MatchBankTransactionDto, tenantId?: string, userId?: string) {
    this.requireTenant(tenantId);
    return this.bankTransactionRepo.manager.transaction(async (manager) => {
      const txRepo = manager.getRepository(BankTransaction);
      const auditRepo = manager.getRepository(BankReconciliationAudit);
      const transaction = await txRepo.findOne({
        where: { id, tenantId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!transaction) throw new NotFoundException(`Bank transaction ${id} not found`);
      if (transaction.reconciliationStatus !== 'unmatched') {
        throw new BadRequestException('Bank transaction is already matched');
      }

      const target = await this.lockAndFindReconciliationTarget(manager, dto.matchedRecordType, dto.matchedRecordId, tenantId);
      if (this.money(target.amount) !== this.money(transaction.amount)) {
        throw new BadRequestException('Bank transaction amount must equal the matched finance record');
      }
      const expectedDirection = dto.matchedRecordType === 'expense' ? 'debit' : 'credit';
      if (transaction.direction !== expectedDirection) {
        throw new BadRequestException(`A ${transaction.direction} transaction cannot match a ${dto.matchedRecordType}`);
      }
      const duplicate = await txRepo.createQueryBuilder('bankTx')
        .setLock('pessimistic_write')
        .where('bankTx.tenantId = :tenantId', { tenantId })
        .andWhere('bankTx.reconciliationStatus = :status', { status: 'matched' })
        .andWhere('bankTx.matchedRecordType = :type', { type: dto.matchedRecordType })
        .andWhere('bankTx.matchedRecordId = :recordId', { recordId: dto.matchedRecordId })
        .getOne();
      if (duplicate) throw new BadRequestException('Finance record is already reconciled to another bank transaction');

      const previousStatus = transaction.reconciliationStatus;
      transaction.reconciliationStatus = 'matched';
      transaction.matchedRecordType = dto.matchedRecordType;
      transaction.matchedRecordId = dto.matchedRecordId;
      transaction.matchedAt = new Date();
      transaction.matchedBy = userId;
      transaction.matchNote = dto.note;
      await txRepo.save(transaction);
      await auditRepo.save(auditRepo.create({
        tenantId,
        transactionId: transaction.id,
        fromStatus: previousStatus,
        toStatus: 'matched',
        matchedRecordType: dto.matchedRecordType,
        matchedRecordId: dto.matchedRecordId,
        note: dto.note,
        changedBy: userId,
      }));
      return transaction;
    });
  }

  async unmatchBankTransaction(id: string, dto: UnmatchBankTransactionDto, tenantId?: string, userId?: string) {
    this.requireTenant(tenantId);
    return this.bankTransactionRepo.manager.transaction(async (manager) => {
      const txRepo = manager.getRepository(BankTransaction);
      const auditRepo = manager.getRepository(BankReconciliationAudit);
      const transaction = await txRepo.findOne({
        where: { id, tenantId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!transaction) throw new NotFoundException(`Bank transaction ${id} not found`);
      if (transaction.reconciliationStatus !== 'matched') {
        throw new BadRequestException('Bank transaction is already unmatched');
      }
      const oldType = transaction.matchedRecordType;
      const oldId = transaction.matchedRecordId;
      transaction.reconciliationStatus = 'unmatched';
      transaction.matchedRecordType = undefined;
      transaction.matchedRecordId = undefined;
      transaction.matchedAt = undefined;
      transaction.matchedBy = undefined;
      transaction.matchNote = undefined;
      await txRepo.save(transaction);
      await auditRepo.save(auditRepo.create({
        tenantId,
        transactionId: transaction.id,
        fromStatus: 'matched',
        toStatus: 'unmatched',
        matchedRecordType: oldType,
        matchedRecordId: oldId,
        note: dto.note,
        changedBy: userId,
      }));
      return transaction;
    });
  }

  async bankTransactionAudit(id: string, tenantId?: string) {
    this.requireTenant(tenantId);
    const transaction = await this.bankTransactionRepo.findOne({ where: { id, tenantId } });
    if (!transaction) throw new NotFoundException(`Bank transaction ${id} not found`);
    return this.reconciliationAuditRepo.find({
      where: { transactionId: id, tenantId },
      order: { createdAt: 'ASC' },
    });
  }

  async getWallet(tenantId?: string) {
    this.requireTenant(tenantId);
    const tenant = await this.tenantRepo.findOne({ where: { id: tenantId } });
    if (!tenant) throw new NotFoundException('Business wallet not found');
    const withdrawals = await this.withdrawalRepo.find({
      where: { tenantId },
      order: { createdAt: 'DESC' },
      take: 50,
    });
    return {
      availableBalance: this.round(Number(tenant.balance || 0)),
      pendingBalance: this.round(Number(tenant.pendingBalance || 0)),
      currency: tenant.currency || 'NGN',
      withdrawals,
    };
  }

  async requestWithdrawal(dto: CreateWalletWithdrawalDto, tenantId?: string, userId?: string) {
    this.requireTenant(tenantId);
    const tenant = await this.tenantRepo.findOne({ where: { id: tenantId } });
    if (!tenant) throw new NotFoundException('Business wallet not found');
    const amount = this.round(dto.amount);
    const available = this.round(Number(tenant.balance || 0));
    if (amount > available) {
      throw new BadRequestException(`Withdrawal amount exceeds available balance of ${available}`);
    }
    return this.tenantRepo.manager.transaction(async (manager) => {
      const withdrawal = await manager.getRepository(WalletWithdrawal).save(
        manager.getRepository(WalletWithdrawal).create({
          tenantId,
          requestedBy: userId,
          amount,
          bankName: dto.bankName.trim(),
          accountName: dto.accountName.trim(),
          accountNumber: dto.accountNumber.trim(),
          status: 'pending',
          note: dto.note?.trim(),
        }),
      );
      tenant.balance = this.round(available - amount);
      tenant.pendingBalance = this.round(Number(tenant.pendingBalance || 0) + amount);
      await manager.save(tenant);
      return withdrawal;
    });
  }

  async updateWithdrawalStatus(
    id: string,
    dto: UpdateWalletWithdrawalDto,
    tenantId?: string,
    userId?: string,
  ) {
    this.requireTenant(tenantId);
    return this.tenantRepo.manager.transaction(async (manager) => {
      const withdrawalRepo = manager.getRepository(WalletWithdrawal);
      const withdrawal = await withdrawalRepo.findOne({ where: { id, tenantId } });
      if (!withdrawal) throw new NotFoundException('Withdrawal request not found');
      const previous = withdrawal.status;
      withdrawal.status = dto.status;
      withdrawal.note = dto.note?.trim() || withdrawal.note;
      withdrawal.processedBy = userId;
      withdrawal.processedAt = new Date();
      await withdrawalRepo.save(withdrawal);

      if (previous !== 'paid' && dto.status === 'paid') {
        const tenant = await manager.findOne(Tenant, { where: { id: tenantId } });
        if (tenant) {
          tenant.pendingBalance = this.round(Math.max(0, Number(tenant.pendingBalance || 0) - this.round(Number(withdrawal.amount))));
          await manager.save(tenant);
        }
      } else if (previous !== 'rejected' && dto.status === 'rejected') {
        const tenant = await manager.findOne(Tenant, { where: { id: tenantId } });
        if (tenant) {
          tenant.balance = this.round(Number(tenant.balance || 0) + this.round(Number(withdrawal.amount)));
          tenant.pendingBalance = this.round(Math.max(0, Number(tenant.pendingBalance || 0) - this.round(Number(withdrawal.amount))));
          await manager.save(tenant);
        }
      }
      return withdrawal;
    });
  }

  private requireTenant(tenantId?: string): asserts tenantId is string {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
  }

  private validateJournalLines(lines: Array<{
    accountCode: string; accountName: string; debit: number; credit: number;
  }>, requireBalanced: boolean): void {
    if (!lines || lines.length < 2) throw new BadRequestException('A journal entry must contain at least two lines');
    let debitTotal = 0;
    let creditTotal = 0;
    for (const line of lines) {
      const debit = Number(line.debit);
      const credit = Number(line.credit);
      if (!Number.isFinite(debit) || !Number.isFinite(credit) || debit < 0 || credit < 0) {
        throw new BadRequestException('Journal line amounts must be valid non-negative amounts');
      }
      if ((debit > 0) === (credit > 0)) {
        throw new BadRequestException('Each journal line must have an amount on exactly one side');
      }
      debitTotal += Math.round(debit * 100);
      creditTotal += Math.round(credit * 100);
    }
    if (requireBalanced && debitTotal !== creditTotal) {
      throw new BadRequestException('Journal entry debits and credits must balance before posting');
    }
  }

  private async journalEntryWithLines(entry: JournalEntry, tenantId?: string, manager?: EntityManager) {
    const repository = manager ? manager.getRepository(JournalEntryLine) : this.journalLineRepo;
    const lines = await repository.find({
      where: { entryId: entry.id, tenantId },
      order: { createdAt: 'ASC' },
    });
    return { ...entry, lines };
  }

  private async lockAndFindReconciliationTarget(
    manager: EntityManager,
    type: MatchBankTransactionDto['matchedRecordType'],
    id: string,
    tenantId: string,
  ): Promise<{ amount: number }> {
    if (type === 'expense') {
      const record = await manager.getRepository(Expense).findOne({
        where: { id, tenantId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!record) throw new NotFoundException('Expense record not found in this tenant');
      if (record.status !== 'active') throw new BadRequestException('Only active expenses can be reconciled');
      return { amount: Number(record.amount || 0) };
    }
    if (type === 'income') {
      const record = await manager.getRepository(Income).findOne({
        where: { id, tenantId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!record) throw new NotFoundException('Income record not found in this tenant');
      if (record.status !== 'active') throw new BadRequestException('Only active income can be reconciled');
      return { amount: Number(record.amount || 0) };
    }
    const sale = await manager.getRepository(Sale).findOne({
      where: { id, tenantId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!sale) throw new NotFoundException('Sale not found in this tenant');
    if (sale.status !== 'completed' && sale.status !== 'active') {
      throw new BadRequestException('Only completed sales can be reconciled');
    }
    return { amount: Number(sale.total || 0) };
  }

  private dateKey(value: string): string {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) throw new BadRequestException('Invalid statement date');
    return date.toISOString().slice(0, 10);
  }

  private money(value: number): number {
    return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
  }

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
        .andWhere("COALESCE(i.source, '') <> 'pos_sale'")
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
