import { rangeEnd } from '../../common/dates';
import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { EmailService } from '../../integrations/email/email.service';
import { dayBounds } from '../../common/dates';
import { v4 as uuidv4 } from 'uuid';
import { ReportSchedule, ReportSnapshot } from './entities';
import { Product } from '../product/entities/product.entity';
import { Sale, SaleItem } from '../pos/entities';
import { Expense, Income } from '../finance/entities';
import { CompareReportsDto, CreateReportScheduleDto, UpdateReportScheduleDto } from './reports.dto';

@Injectable()
export class ReportsService {
  constructor(
    @InjectRepository(ReportSnapshot) private snapshotRepo: Repository<ReportSnapshot>,
    @InjectRepository(ReportSchedule) private scheduleRepo: Repository<ReportSchedule>,
    @InjectRepository(Product) private productRepo: Repository<Product>,
    @InjectRepository(Sale) private saleRepo: Repository<Sale>,
    @InjectRepository(SaleItem) private saleItemRepo: Repository<SaleItem>,
    @InjectRepository(Expense) private expenseRepo: Repository<Expense>,
    @InjectRepository(Income) private incomeRepo: Repository<Income>,
    private readonly dataSource: DataSource,
    private readonly email: EmailService,
  ) {}

  // ─── Scheduled delivery ───────────────────────────────────────────────

  /**
   * Deliver every schedule whose local delivery time has passed for the
   * current period and that hasn't been delivered in that period yet.
   * Called by the scheduler every few minutes.
   */
  async runDueSchedules(now = new Date()): Promise<number> {
    const schedules = await this.scheduleRepo.find({ where: { status: 'configured' } as any });
    let delivered = 0;
    for (const schedule of schedules) {
      if (!this.isDue(schedule, now)) continue;
      try {
        await this.deliverSchedule(schedule, now);
        delivered += 1;
      } catch (error) {
        schedule.deliveryStatus = 'failed';
        schedule.lastDeliveryMessage = `Delivery failed: ${(error as Error).message}`.slice(0, 500);
        schedule.lastDeliveryAt = now;
        await this.scheduleRepo.save(schedule);
      }
    }
    return delivered;
  }

  private localParts(at: Date, timeZone: string) {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23',
    }).formatToParts(at);
    const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
    const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
    return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}`, weekday, day: Number(get('day')), month: `${get('year')}-${get('month')}` };
  }

  private isDue(schedule: ReportSchedule, now: Date): boolean {
    const tz = schedule.timezone || 'Africa/Lagos';
    const local = this.localParts(now, tz);
    if (local.time < (schedule.localTime || '08:00')) return false;
    if (schedule.recurrence === 'weekly' && local.weekday !== Number(schedule.dayOfWeek ?? 1)) return false;
    if (schedule.recurrence === 'monthly' && local.day !== Number(schedule.dayOfMonth ?? 1)) return false;
    if (!schedule.lastDeliveryAt) return true;
    const last = new Date(schedule.lastDeliveryAt);
    // Delivered (or generated without email) today already: wait for the next period.
    if (this.localParts(last, tz).date === local.date && schedule.deliveryStatus !== 'failed') return false;
    // A failed attempt is retried at most once an hour.
    if (schedule.deliveryStatus === 'failed') return now.getTime() - last.getTime() > 60 * 60 * 1000;
    return true;
  }

  /** Previous full period in the schedule's timezone (yesterday / last 7 days / last month). */
  private reportPeriod(schedule: ReportSchedule, now: Date) {
    const tz = schedule.timezone || 'Africa/Lagos';
    const today = dayBounds(now, tz);
    const days = schedule.recurrence === 'daily' ? 1 : schedule.recurrence === 'weekly' ? 7 : 30;
    const from = new Date(today.start.getTime() - days * 24 * 60 * 60 * 1000);
    return { from: from.toISOString(), to: new Date(today.start.getTime() - 1).toISOString() };
  }

  async deliverSchedule(schedule: ReportSchedule, now = new Date()) {
    const period = this.reportPeriod(schedule, now);
    const query = { ...(schedule.params || {}), ...period };
    const data = await this.runReport(schedule.reportType, query, schedule.tenantId);
    const configError = await this.email.getConfigurationError();
    if (configError) {
      schedule.deliveryStatus = 'unavailable';
      schedule.lastDeliveryMessage = `Report generated but not emailed: ${configError}`;
      schedule.lastDeliveryAt = now;
      await this.scheduleRepo.save(schedule);
      return;
    }
    const title = `${schedule.name} (${period.from.slice(0, 10)} to ${period.to.slice(0, 10)})`;
    try {
      await this.email.send({
        to: schedule.recipients,
        from: await this.email.getEffectiveSender(),
        subject: title,
        html: this.renderReportHtml(title, data),
        text: `${title}\n\n${JSON.stringify(data, null, 2)}`,
        idempotencyKey: `report-${schedule.id}-${period.to.slice(0, 10)}`,
      });
    } catch (error: any) {
      // Record the failure on the schedule instead of surfacing a 500.
      schedule.deliveryStatus = 'failed';
      schedule.lastDeliveryAt = now;
      schedule.lastDeliveryMessage = `Email delivery failed: ${String(error?.message || error).slice(0, 300)}`;
      await this.scheduleRepo.save(schedule);
      return;
    }
    schedule.deliveryStatus = 'delivered';
    schedule.lastDeliveryAt = now;
    schedule.lastDeliveryMessage = `Delivered to ${schedule.recipients.length} recipient(s)`;
    await this.scheduleRepo.save(schedule);
  }

  async runReport(type: string, query: any, tenantId: string): Promise<any> {
    switch (type) {
      case 'sales-summary': return this.salesSummary(query, tenantId);
      case 'inventory-valuation': return this.inventoryValuation(query, tenantId);
      case 'top-products': return this.topProducts(query, tenantId);
      case 'low-stock': return this.lowStock(query, tenantId);
      case 'tax-report': return this.taxReport(query, tenantId);
      case 'profit-loss': return this.profitLoss(query, tenantId);
      case 'balance-sheet': return this.balanceSheet(query, tenantId);
      case 'cash-flow': return this.cashFlow(query, tenantId);
      default: throw new BadRequestException(`Unknown report type ${type}`);
    }
  }

  private renderReportHtml(title: string, data: any): string {
    const esc = (v: any) => String(v ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
    const label = (k: string) => esc(k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()));
    const rows = Object.entries(data || {})
      .filter(([, v]) => v === null || ['string', 'number', 'boolean'].includes(typeof v))
      .map(([k, v]) => `<tr><td style="padding:6px 12px;color:#555">${label(k)}</td><td style="padding:6px 12px;text-align:right;font-weight:600">${esc(typeof v === 'number' ? v.toLocaleString('en-NG') : v)}</td></tr>`)
      .join('');
    const lists = Object.entries(data || {})
      .filter(([, v]) => Array.isArray(v) && v.length && typeof v[0] === 'object')
      .map(([k, v]) => {
        const items = (v as any[]).slice(0, 15);
        const cols = Object.keys(items[0]).slice(0, 5);
        return `<h3 style="margin:20px 0 6px;color:#3b1f6e">${label(k)}</h3><table style="border-collapse:collapse;width:100%;font-size:13px">
          <tr>${cols.map((c) => `<th style="text-align:left;padding:6px;border-bottom:1px solid #ddd">${label(c)}</th>`).join('')}</tr>
          ${items.map((row) => `<tr>${cols.map((c) => `<td style="padding:6px;border-bottom:1px solid #f0f0f0">${esc(row[c])}</td>`).join('')}</tr>`).join('')}</table>`;
      }).join('');
    return `<div style="font-family:Arial,sans-serif;max-width:640px"><h2 style="color:#3b1f6e">${esc(title)}</h2>
      <table style="border-collapse:collapse;width:100%">${rows}</table>${lists}
      <p style="color:#999;font-size:12px;margin-top:24px">Sent by Kontorol scheduled reports</p></div>`;
  }

  // ─── Statements ───────────────────────────────────────────────────────

  /**
   * Management balance sheet derived from operational data (inventory at
   * cost, receivables, payables, wallet). It is not a substitute for an
   * accountant's ledger, but it answers "what do we own and owe" from live data.
   */
  async balanceSheet(query: any = {}, tenantId?: string): Promise<any> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    const asOf = query.to ? rangeEnd(query.to) : new Date();
    const q = (sql: string, params: any[]) => this.dataSource.query(sql, params).then((r: any[]) => Number(r?.[0]?.v || 0));
    const [inventory, receivables, payables, wallet, cashSales, otherIncome, expenses, supplierPaid, taxCollected] = await Promise.all([
      q(`SELECT COALESCE(SUM(GREATEST("stockQty",0) * COALESCE("costPrice",0)),0) v FROM products WHERE "tenantId" = $1`, [tenantId]),
      q(`SELECT COALESCE(SUM(GREATEST(balance,0)),0) v FROM customers WHERE "tenantId" = $1`, [tenantId]),
      q(`SELECT COALESCE(SUM(GREATEST(balance,0)),0) v FROM suppliers WHERE "tenantId" = $1`, [tenantId]),
      q(`SELECT COALESCE(balance,0) + COALESCE("clearingBalance",0) + COALESCE("pendingBalance",0) v FROM tenants WHERE id = $1`, [tenantId]),
      q(`SELECT COALESCE(SUM(total),0) v FROM sales WHERE "tenantId" = $1 AND status IN ('completed','active') AND "createdAt" <= $2 AND COALESCE("paymentMethod",'') !~* 'credit|account|paystack|monnify'`, [tenantId, asOf]),
      q(`SELECT COALESCE(SUM(amount),0) v FROM income WHERE "tenantId" = $1 AND COALESCE(source,'') <> 'pos_sale' AND date <= $2`, [tenantId, asOf]),
      q(`SELECT COALESCE(SUM(amount),0) v FROM expenses WHERE "tenantId" = $1 AND date <= $2`, [tenantId, asOf]),
      q(`SELECT COALESCE(SUM(ABS(amount)),0) v FROM supplier_payments WHERE "tenantId" = $1 AND "createdAt" <= $2`, [tenantId, asOf]),
      q(`SELECT COALESCE(SUM(tax),0) v FROM sales WHERE "tenantId" = $1 AND status IN ('completed','active') AND "createdAt" <= $2`, [tenantId, asOf]),
    ]);
    const cash = this.round(cashSales + otherIncome - expenses - supplierPaid);
    const assets = { cashAndBank: cash, inventoryAtCost: this.round(inventory), customerReceivables: this.round(receivables), kontorolWallet: this.round(wallet) };
    const liabilities = { supplierPayables: this.round(payables), taxCollected: this.round(taxCollected) };
    const totalAssets = this.round(Object.values(assets).reduce((a, b) => a + b, 0));
    const totalLiabilities = this.round(Object.values(liabilities).reduce((a, b) => a + b, 0));
    return {
      asOf: asOf.toISOString(),
      ...assets,
      totalAssets,
      ...liabilities,
      totalLiabilities,
      equity: this.round(totalAssets - totalLiabilities),
      basis: 'Derived from sales, expenses, stock, customer and supplier balances and the wallet',
      generatedAt: new Date().toISOString(),
    };
  }

  /** Cash in and out for a period, by source. */
  async cashFlow(query: any = {}, tenantId?: string): Promise<any> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    const range = this.dateRange(query.from, query.to) || { from: new Date(Date.now() - 30 * 86400000), to: new Date() };
    const q = (sql: string) => this.dataSource.query(sql, [tenantId, range.from, range.to]).then((r: any[]) => Number(r?.[0]?.v || 0));
    const [salesCash, customerPayments, otherIncome, walletPayouts, expenses, supplierPayments, refunds] = await Promise.all([
      q(`SELECT COALESCE(SUM(total),0) v FROM sales WHERE "tenantId" = $1 AND status IN ('completed','active') AND "createdAt" BETWEEN $2 AND $3 AND COALESCE("paymentMethod",'') !~* 'credit|account'`),
      q(`SELECT COALESCE(SUM(-amount),0) v FROM customer_ledger WHERE "tenantId" = $1 AND type = 'payment' AND "createdAt" BETWEEN $2 AND $3`),
      q(`SELECT COALESCE(SUM(amount),0) v FROM income WHERE "tenantId" = $1 AND COALESCE(source,'') <> 'pos_sale' AND date BETWEEN $2 AND $3`),
      q(`SELECT COALESCE(SUM(-amount),0) v FROM wallet_entries WHERE "tenantId" = $1 AND kind = 'withdrawal_paid' AND "createdAt" BETWEEN $2 AND $3`),
      q(`SELECT COALESCE(SUM(amount),0) v FROM expenses WHERE "tenantId" = $1 AND date BETWEEN $2 AND $3`),
      q(`SELECT COALESCE(SUM(ABS(amount)),0) v FROM supplier_payments WHERE "tenantId" = $1 AND "createdAt" BETWEEN $2 AND $3`),
      q(`SELECT COALESCE(SUM(total),0) v FROM sales WHERE "tenantId" = $1 AND status = 'refunded' AND "refundedAt" BETWEEN $2 AND $3`),
    ]);
    const inflows = { salesReceipts: this.round(salesCash), customerCreditPayments: this.round(customerPayments), otherIncome: this.round(otherIncome), walletPayoutsReceived: this.round(walletPayouts) };
    const outflows = { expenses: this.round(expenses), supplierPayments: this.round(supplierPayments), customerRefunds: this.round(refunds) };
    const totalIn = this.round(Object.values(inflows).reduce((a, b) => a + b, 0));
    const totalOut = this.round(Object.values(outflows).reduce((a, b) => a + b, 0));
    return { period: range, ...inflows, totalInflows: totalIn, ...outflows, totalOutflows: totalOut, netCashFlow: this.round(totalIn - totalOut), generatedAt: new Date().toISOString() };
  }

  async compare(dto: CompareReportsDto, tenantId?: string): Promise<any> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    const periodA = this.validatedRange(dto.periodA?.from, dto.periodA?.to, 'periodA');
    const periodB = this.validatedRange(dto.periodB?.from, dto.periodB?.to, 'periodB');
    const generatedAt = new Date().toISOString();
    const [metricsA, metricsB] = await Promise.all([
      this.comparisonMetrics(tenantId, periodA),
      this.comparisonMetrics(tenantId, periodB),
    ]);
    const changes: Record<string, { difference: number; percentChange: number | null }> = {};
    for (const key of Object.keys(metricsA) as Array<keyof typeof metricsA>) {
      const difference = this.round(metricsB[key] - metricsA[key]);
      changes[key] = {
        difference,
        percentChange: metricsA[key] === 0
          ? null
          : this.round((difference / Math.abs(metricsA[key])) * 100),
      };
    }
    return {
      periodA: { from: periodA.from, to: periodA.to, metrics: metricsA },
      periodB: { from: periodB.from, to: periodB.to, metrics: metricsB },
      changes,
      generatedAt,
    };
  }

  async createSchedule(
    dto: CreateReportScheduleDto,
    tenantId?: string,
    branchId?: string,
    userId?: string,
  ): Promise<ReportSchedule> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    this.validateSchedule(dto);
    return this.scheduleRepo.save(this.scheduleRepo.create({
      id: uuidv4(),
      tenantId,
      branchId,
      name: dto.name.trim(),
      reportType: dto.reportType,
      recipients: this.normalizeRecipients(dto.recipients),
      recurrence: dto.recurrence,
      timezone: dto.timezone,
      localTime: dto.localTime,
      dayOfWeek: dto.dayOfWeek,
      dayOfMonth: dto.dayOfMonth,
      params: dto.params,
      status: 'configured',
      deliveryStatus: 'pending',
      lastDeliveryMessage: 'Scheduled. The first report is sent at the next delivery time.',
      createdBy: userId,
    }));
  }

  async listSchedules(tenantId?: string): Promise<ReportSchedule[]> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    return this.scheduleRepo.find({ where: { tenantId }, order: { createdAt: 'DESC' } });
  }

  async getSchedule(id: string, tenantId?: string): Promise<ReportSchedule> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    const schedule = await this.scheduleRepo.findOne({ where: { id, tenantId } });
    if (!schedule) throw new NotFoundException(`Report schedule ${id} not found`);
    return schedule;
  }

  async updateSchedule(id: string, dto: UpdateReportScheduleDto, tenantId?: string): Promise<ReportSchedule> {
    if (!tenantId) throw new BadRequestException('Tenant context is required');
    const schedule = await this.getSchedule(id, tenantId);
    const recurrence = dto.recurrence ?? schedule.recurrence;
    const dayOfWeek = dto.dayOfWeek !== undefined
      ? dto.dayOfWeek
      : recurrence === schedule.recurrence ? schedule.dayOfWeek : undefined;
    const dayOfMonth = dto.dayOfMonth !== undefined
      ? dto.dayOfMonth
      : recurrence === schedule.recurrence ? schedule.dayOfMonth : undefined;
    const next = { ...schedule, ...dto, recurrence, dayOfWeek, dayOfMonth };
    this.validateSchedule(next);
    if (dto.name !== undefined) schedule.name = dto.name.trim();
    if (dto.reportType !== undefined) schedule.reportType = dto.reportType;
    if (dto.recipients !== undefined) schedule.recipients = this.normalizeRecipients(dto.recipients);
    if (dto.recurrence !== undefined) schedule.recurrence = dto.recurrence;
    if (dto.timezone !== undefined) schedule.timezone = dto.timezone;
    if (dto.localTime !== undefined) schedule.localTime = dto.localTime;
    schedule.dayOfWeek = dayOfWeek;
    schedule.dayOfMonth = dayOfMonth;
    if (dto.params !== undefined) schedule.params = dto.params;
    if (dto.status !== undefined) schedule.status = dto.status;
    return this.scheduleRepo.save(schedule);
  }

  async removeSchedule(id: string, tenantId?: string): Promise<void> {
    const schedule = await this.getSchedule(id, tenantId);
    await this.scheduleRepo.remove(schedule);
  }

  private validateSchedule(input: {
    recurrence: 'daily' | 'weekly' | 'monthly';
    timezone: string;
    localTime: string;
    dayOfWeek?: number;
    dayOfMonth?: number;
  }): void {
    if (!input || !['daily', 'weekly', 'monthly'].includes(input.recurrence)) {
      throw new BadRequestException('Unsupported schedule recurrence');
    }
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(input.localTime || '')) {
      throw new BadRequestException('localTime must use 24-hour HH:mm format');
    }
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: input.timezone });
    } catch {
      throw new BadRequestException('timezone must be a valid IANA timezone');
    }
    if (input.recurrence === 'weekly' && (input.dayOfWeek === undefined || input.dayOfMonth !== undefined)) {
      throw new BadRequestException('Weekly schedules require dayOfWeek and must not set dayOfMonth');
    }
    if (input.recurrence === 'monthly' && (input.dayOfMonth === undefined || input.dayOfWeek !== undefined)) {
      throw new BadRequestException('Monthly schedules require dayOfMonth and must not set dayOfWeek');
    }
    if (input.recurrence === 'daily' && (input.dayOfWeek !== undefined || input.dayOfMonth !== undefined)) {
      throw new BadRequestException('Daily schedules must not include weekday or month-day fields');
    }
  }

  private normalizeRecipients(recipients: string[]): string[] {
    return [...new Set(recipients.map((recipient) => recipient.trim().toLowerCase()))];
  }

  private async comparisonMetrics(tenantId: string, range: { from: Date; to: Date }) {
    const [sales, expenses, income] = await Promise.all([
      this.saleRepo.createQueryBuilder('s')
        .select("COUNT(CASE WHEN s.status IN ('completed', 'active') THEN 1 END)", 'count')
        .addSelect("COALESCE(SUM(CASE WHEN s.status IN ('completed', 'active') THEN s.total ELSE 0 END), 0)", 'revenue')
        .addSelect("COALESCE(SUM(CASE WHEN s.status IN ('completed', 'active') THEN s.tax ELSE 0 END), 0)", 'tax')
        .where('s.tenantId = :tenantId', { tenantId })
        .andWhere('s.createdAt BETWEEN :from AND :to', range)
        .getRawOne(),
      this.expenseRepo.createQueryBuilder('e')
        .select('COALESCE(SUM(e.amount), 0)', 'total')
        .where('e.tenantId = :tenantId', { tenantId })
        .andWhere('e.date BETWEEN :from AND :to', range)
        .getRawOne(),
      this.incomeRepo.createQueryBuilder('i')
        .select('COALESCE(SUM(i.amount), 0)', 'total')
        .where('i.tenantId = :tenantId', { tenantId })
        .andWhere('i.date BETWEEN :from AND :to', range)
        .getRawOne(),
    ]);
    const salesRevenue = this.round(Number(sales?.revenue || 0));
    const recordedIncome = this.round(Number(income?.total || 0));
    const totalExpenses = this.round(Number(expenses?.total || 0));
    return {
      salesCount: Number(sales?.count || 0),
      salesRevenue,
      taxCollected: this.round(Number(sales?.tax || 0)),
      recordedIncome,
      totalIncome: this.round(salesRevenue + recordedIncome),
      totalExpenses,
      netPosition: this.round(salesRevenue + recordedIncome - totalExpenses),
    };
  }

  private validatedRange(from: string, to: string, name: string): { from: Date; to: Date } {
    const fromDate = new Date(from);
    const toDate = rangeEnd(to);
    if (!Number.isFinite(fromDate.getTime()) || !Number.isFinite(toDate.getTime())) {
      throw new BadRequestException(`${name} requires valid from and to dates`);
    }
    if (fromDate > toDate) throw new BadRequestException(`${name}.from must not be after ${name}.to`);
    const normalizedTo = /^\d{4}-\d{2}-\d{2}$/.test(to)
      ? new Date(`${to}T23:59:59.999Z`)
      : toDate;
    return { from: fromDate, to: normalizedTo };
  }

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
      to: to ? rangeEnd(to) : new Date(),
    };
  }

  private round(value: number): number {
    return Math.round((Number(value) || 0) * 100) / 100;
  }
}
