import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, LessThanOrEqual, Repository } from 'typeorm';
import { Tenant } from '../../tenant/entities/tenant.entity';
import { PlatformConfigService } from '../platform-config/platform-config.service';
import { NotificationsService } from '../notifications/notifications.service';
import { WalletEntry, WalletWithdrawal } from './entities';
import { CreateWalletWithdrawalDto } from './finance.dto';

const round = (value: number) => Math.round((Number(value) || 0) * 100) / 100;
const naira = (value: number) => `₦${round(value).toLocaleString('en-NG')}`;

type Bucket = 'clearing' | 'available' | 'withdrawing';

/**
 * Business wallet.
 *
 * Money collected by the platform for a business's online-store orders lands
 * in `clearing` (minus the platform fee). It becomes `available` when the
 * order is fulfilled/delivered, or automatically after the clearance period.
 * A withdrawal request moves money from available to `withdrawing`; platform
 * staff then approve and pay it out (or reject it, which returns the money).
 *
 * Balances live on the tenant row (balance = available, clearingBalance,
 * pendingBalance = withdrawing) and every change writes a WalletEntry, keyed
 * so the same payment/order/withdrawal can never be applied twice.
 */
@Injectable()
export class WalletService {
  private readonly logger = new Logger(WalletService.name);

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(WalletEntry) private readonly entries: Repository<WalletEntry>,
    @InjectRepository(WalletWithdrawal) private readonly withdrawals: Repository<WalletWithdrawal>,
    private readonly platformConfig: PlatformConfigService,
    private readonly notifications: NotificationsService,
  ) {}

  // ─── Reads ────────────────────────────────────────────────────────────

  async getWallet(tenantId: string) {
    const tenant = await this.dataSource.getRepository(Tenant).findOne({ where: { id: tenantId } });
    if (!tenant) throw new NotFoundException('Business wallet not found');
    const [entries, withdrawals, rules] = await Promise.all([
      this.entries.find({ where: { tenantId }, order: { createdAt: 'DESC' }, take: 50 }),
      this.withdrawals.find({ where: { tenantId }, order: { createdAt: 'DESC' }, take: 50 }),
      this.rules(),
    ]);
    const lifetime = await this.entries.createQueryBuilder('e')
      .select('COALESCE(SUM(CASE WHEN e.kind = :sale THEN e.amount ELSE 0 END), 0)', 'gross')
      .addSelect('COALESCE(SUM(CASE WHEN e.kind = :fee THEN -e.amount ELSE 0 END), 0)', 'fees')
      .addSelect('COALESCE(SUM(CASE WHEN e.kind = :paid THEN -e.amount ELSE 0 END), 0)', 'paidOut')
      .where('e.tenantId = :tenantId', { tenantId, sale: 'online_sale', fee: 'platform_fee', paid: 'withdrawal_paid' })
      .getRawOne();
    return {
      availableBalance: round(tenant.balance),
      clearingBalance: round((tenant as any).clearingBalance),
      pendingBalance: round(tenant.pendingBalance),
      currency: tenant.currency || 'NGN',
      totals: {
        grossSales: round(lifetime?.gross),
        platformFees: round(lifetime?.fees),
        paidOut: round(lifetime?.paidOut),
      },
      rules,
      entries,
      withdrawals,
    };
  }

  async rules() {
    const [feePercent, clearanceDays, minWithdrawal] = await Promise.all([
      this.platformConfig.getNumber('PLATFORM_FEE_PERCENT', 1.5),
      this.platformConfig.getNumber('WALLET_CLEARANCE_DAYS', 3),
      this.platformConfig.getNumber('WALLET_MIN_WITHDRAWAL', 1000),
    ]);
    return {
      feePercent: Math.min(Math.max(feePercent, 0), 20),
      clearanceDays: Math.max(clearanceDays, 0),
      minWithdrawal: Math.max(minWithdrawal, 0),
    };
  }

  // ─── Credits from online sales ────────────────────────────────────────

  /** Credit a paid online order to clearing, net of the platform fee. Idempotent per payment reference. */
  async creditOnlineSale(input: {
    tenantId: string; orderId: string; orderNumber: string; amount: number; reference: string; provider: string;
  }) {
    const { feePercent, clearanceDays } = await this.rules();
    const gross = round(input.amount);
    if (gross <= 0) return;
    const fee = round((gross * feePercent) / 100);
    const releaseAt = new Date(Date.now() + clearanceDays * 24 * 60 * 60 * 1000);

    const applied = await this.dataSource.transaction(async (manager) => {
      const tenant = await this.lockTenant(manager, input.tenantId);
      if (await manager.findOne(WalletEntry, { where: { tenantId: input.tenantId, kind: 'online_sale', reference: input.reference } })) {
        return false;
      }
      await this.post(manager, tenant, {
        kind: 'online_sale', bucket: 'clearing', amount: gross, reference: input.reference, orderId: input.orderId,
        description: `Online order ${input.orderNumber} paid via ${input.provider}`, releaseAt,
      });
      if (fee > 0) {
        await this.post(manager, tenant, {
          kind: 'platform_fee', bucket: 'clearing', amount: -fee, reference: input.reference, orderId: input.orderId,
          description: `Platform fee (${feePercent}%) on ${input.orderNumber}`,
        });
      }
      return true;
    });
    if (applied) {
      await this.notifications.notify(input.tenantId, {
        type: 'wallet.credit',
        title: `${naira(gross - fee)} added to your wallet`,
        message: `Online order ${input.orderNumber} was paid. The money clears to your available balance once the order is delivered, or within ${clearanceDays} day(s).`,
        data: { orderId: input.orderId, reference: input.reference },
        roles: ['accountant'],
      });
    }
  }

  /** Move an order's cleared credit to available. Idempotent per order. */
  async releaseOrder(tenantId: string, orderId: string, reason = 'Order fulfilled') {
    await this.dataSource.transaction(async (manager) => {
      const tenant = await this.lockTenant(manager, tenantId);
      const net = await this.clearingNetForOrder(manager, tenantId, orderId);
      if (net === null || net <= 0) return;
      await this.post(manager, tenant, {
        kind: 'release', bucket: 'available', amount: net, reference: orderId, orderId,
        description: `${reason}: cleared to available balance`,
      });
    });
  }

  /** Reverse an order's credit when it is cancelled or refunded after payment. Idempotent per order. */
  async reverseOrder(tenantId: string, orderId: string, reason: string) {
    await this.dataSource.transaction(async (manager) => {
      const tenant = await this.lockTenant(manager, tenantId);
      if (await manager.findOne(WalletEntry, { where: { tenantId, kind: 'sale_reversal', reference: orderId } })) return;
      const credits = await manager.find(WalletEntry, { where: { tenantId, orderId, kind: In(['online_sale', 'platform_fee']) } });
      if (!credits.length) return;
      const net = round(credits.reduce((sum, e) => sum + Number(e.amount), 0));
      const released = await manager.findOne(WalletEntry, { where: { tenantId, kind: 'release', reference: orderId } });
      await this.post(manager, tenant, {
        kind: 'sale_reversal', bucket: released ? 'available' : 'clearing', amount: -net, reference: orderId, orderId,
        description: `${reason}: payment returned to customer`,
      });
    });
  }

  /** Release every clearing credit whose clearance date has passed. Called by the scheduler. */
  async releaseDue(): Promise<number> {
    const due = await this.entries.find({
      where: { kind: 'online_sale', releaseAt: LessThanOrEqual(new Date()) },
      take: 500,
      order: { releaseAt: 'ASC' },
    });
    let released = 0;
    for (const entry of due) {
      if (!entry.orderId) continue;
      const done = await this.entries.count({
        where: [
          { tenantId: entry.tenantId, kind: 'release', reference: entry.orderId },
          { tenantId: entry.tenantId, kind: 'sale_reversal', reference: entry.orderId },
        ],
      });
      if (done) continue;
      await this.releaseOrder(entry.tenantId, entry.orderId, 'Clearance period ended');
      released += 1;
    }
    return released;
  }

  // ─── Withdrawals ──────────────────────────────────────────────────────

  async requestWithdrawal(dto: CreateWalletWithdrawalDto, tenantId: string, userId?: string) {
    const { minWithdrawal } = await this.rules();
    const amount = round(dto.amount);
    if (amount < minWithdrawal) throw new BadRequestException(`The minimum withdrawal is ${naira(minWithdrawal)}`);
    if (!/^\d{10}$/.test(dto.accountNumber.trim())) throw new BadRequestException('Account number must be 10 digits (NUBAN)');

    const withdrawal = await this.dataSource.transaction(async (manager) => {
      const tenant = await this.lockTenant(manager, tenantId);
      const available = round(tenant.balance);
      if (amount > available) {
        throw new BadRequestException(`Withdrawal amount exceeds available balance of ${naira(available)}`);
      }
      const record = await manager.save(manager.create(WalletWithdrawal, {
        tenantId,
        requestedBy: userId,
        amount,
        bankName: dto.bankName.trim(),
        accountName: dto.accountName.trim(),
        accountNumber: dto.accountNumber.trim(),
        status: 'pending',
        note: dto.note?.trim(),
      }));
      await this.post(manager, tenant, {
        kind: 'withdrawal', bucket: 'withdrawing', amount, reference: record.id, withdrawalId: record.id,
        description: `Withdrawal to ${record.bankName} ••${record.accountNumber.slice(-4)}`, createdBy: userId,
      });
      return record;
    });
    await this.notifications.notify(tenantId, {
      type: 'wallet.withdrawal_requested',
      title: `Withdrawal of ${naira(amount)} requested`,
      message: 'Kontorol will review and pay it out to your bank account. You will be notified at each step.',
      data: { withdrawalId: withdrawal.id },
    });
    return withdrawal;
  }

  /** A business can cancel its own withdrawal while it is still pending review. */
  async cancelWithdrawal(id: string, tenantId: string, userId?: string) {
    return this.dataSource.transaction(async (manager) => {
      const record = await manager.findOne(WalletWithdrawal, { where: { id, tenantId }, lock: { mode: 'pessimistic_write' } });
      if (!record) throw new NotFoundException('Withdrawal request not found');
      if (record.status !== 'pending') throw new ConflictException(`A ${record.status} withdrawal can no longer be cancelled`);
      const tenant = await this.lockTenant(manager, tenantId);
      record.status = 'cancelled';
      record.processedBy = userId;
      record.processedAt = new Date();
      await manager.save(record);
      await this.post(manager, tenant, {
        kind: 'withdrawal_reversal', bucket: 'withdrawing', amount: -Number(record.amount), reference: record.id,
        withdrawalId: record.id, description: 'Withdrawal cancelled: returned to available balance', createdBy: userId,
      });
      return record;
    });
  }

  /** Platform staff move a withdrawal through review and payout. */
  async processWithdrawal(
    id: string,
    dto: { status: 'approved' | 'processing' | 'paid' | 'rejected'; note?: string; payoutReference?: string },
    adminUserId?: string,
  ) {
    const allowed: Record<string, string[]> = {
      pending: ['approved', 'rejected'],
      approved: ['processing', 'paid', 'rejected'],
      processing: ['paid', 'rejected'],
    };
    const record = await this.dataSource.transaction(async (manager) => {
      const withdrawal = await manager.findOne(WalletWithdrawal, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!withdrawal) throw new NotFoundException('Withdrawal request not found');
      if (!(allowed[withdrawal.status] || []).includes(dto.status)) {
        throw new ConflictException(`A ${withdrawal.status} withdrawal cannot be marked ${dto.status}`);
      }
      if (dto.status === 'paid' && !dto.payoutReference?.trim()) {
        throw new BadRequestException('Enter the bank transfer reference for the payout');
      }
      const tenant = await this.lockTenant(manager, withdrawal.tenantId);
      withdrawal.status = dto.status;
      withdrawal.note = dto.note?.trim() || withdrawal.note;
      withdrawal.processedBy = adminUserId;
      withdrawal.processedAt = new Date();
      if (dto.payoutReference?.trim()) withdrawal.payoutReference = dto.payoutReference.trim();
      await manager.save(withdrawal);

      if (dto.status === 'paid') {
        await this.post(manager, tenant, {
          kind: 'withdrawal_paid', bucket: 'withdrawing', amount: -Number(withdrawal.amount), reference: withdrawal.id,
          withdrawalId: withdrawal.id, description: `Paid out (ref ${withdrawal.payoutReference})`, createdBy: adminUserId,
          leavesWallet: true,
        });
      } else if (dto.status === 'rejected') {
        await this.post(manager, tenant, {
          kind: 'withdrawal_reversal', bucket: 'withdrawing', amount: -Number(withdrawal.amount), reference: withdrawal.id,
          withdrawalId: withdrawal.id, description: `Withdrawal rejected${dto.note ? `: ${dto.note}` : ''}`, createdBy: adminUserId,
        });
      }
      return withdrawal;
    });

    const titles: Record<string, string> = {
      approved: 'approved', processing: 'being paid out', paid: 'paid', rejected: 'rejected',
    };
    await this.notifications.notify(record.tenantId, {
      type: `wallet.withdrawal_${record.status}`,
      title: `Withdrawal of ${naira(record.amount)} ${titles[record.status]}`,
      message: record.status === 'paid'
        ? `The money was sent to ${record.bankName} ••${record.accountNumber.slice(-4)} (ref ${record.payoutReference}).`
        : record.status === 'rejected'
          ? `The amount is back in your available balance.${record.note ? ` Reason: ${record.note}` : ''}`
          : 'We will let you know when the payout is complete.',
      data: { withdrawalId: record.id },
      email: record.status === 'paid' || record.status === 'rejected',
    });
    return record;
  }

  async listWithdrawalsForAdmin(query: { status?: string; page?: number; limit?: number } = {}) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Number(query.limit) || 25);
    const qb = this.withdrawals.createQueryBuilder('w')
      .leftJoin(Tenant, 't', 't.id = w.tenantId')
      .addSelect(['t.name', 't.slug'])
      .orderBy('w.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);
    if (query.status) qb.where('w.status = :status', { status: query.status });
    const { entities, raw } = await qb.getRawAndEntities();
    const total = await qb.getCount();
    const items = entities.map((w) => {
      const row = raw.find((r: any) => r.w_id === w.id) || {};
      return { ...w, businessName: row.t_name, businessSlug: row.t_slug };
    });
    return { items, total, page, limit };
  }

  // ─── Internals ────────────────────────────────────────────────────────

  private async lockTenant(manager: EntityManager, tenantId: string): Promise<Tenant> {
    const tenant = await manager.findOne(Tenant, { where: { id: tenantId }, lock: { mode: 'pessimistic_write' } });
    if (!tenant) throw new NotFoundException('Business wallet not found');
    return tenant;
  }

  private async clearingNetForOrder(manager: EntityManager, tenantId: string, orderId: string): Promise<number | null> {
    const entries = await manager.find(WalletEntry, { where: { tenantId, orderId } });
    if (!entries.some((e) => e.kind === 'online_sale')) return null;
    if (entries.some((e) => e.kind === 'release' || e.kind === 'sale_reversal')) return null;
    return round(entries.filter((e) => e.kind === 'online_sale' || e.kind === 'platform_fee')
      .reduce((sum, e) => sum + Number(e.amount), 0));
  }

  /**
   * Apply one ledger movement to the tenant balances and record it.
   * - clearing/available: amount adds to that bucket.
   * - release: moves amount from clearing to available.
   * - withdrawal: moves amount from available to withdrawing.
   * - withdrawing with negative amount: leaves withdrawing; back to available
   *   unless `leavesWallet` (paid out).
   */
  private async post(
    manager: EntityManager,
    tenant: Tenant,
    e: {
      kind: string; bucket: Bucket; amount: number; reference: string; orderId?: string; withdrawalId?: string;
      description?: string; releaseAt?: Date; createdBy?: string; leavesWallet?: boolean;
    },
  ) {
    const t = tenant as any;
    const amount = round(e.amount);
    let available = round(t.balance);
    let clearing = round(t.clearingBalance);
    let withdrawing = round(t.pendingBalance);

    if (e.kind === 'release') {
      clearing = round(clearing - amount);
      available = round(available + amount);
    } else if (e.kind === 'withdrawal') {
      available = round(available - amount);
      withdrawing = round(withdrawing + amount);
    } else if (e.bucket === 'withdrawing') {
      withdrawing = round(withdrawing + amount);
      if (!e.leavesWallet) available = round(available - amount);
    } else if (e.bucket === 'clearing') {
      clearing = round(clearing + amount);
    } else {
      available = round(available + amount);
    }

    t.balance = available;
    t.clearingBalance = clearing;
    t.pendingBalance = Math.max(0, withdrawing);
    await manager.save(tenant);
    await manager.save(manager.create(WalletEntry, {
      tenantId: tenant.id,
      kind: e.kind,
      bucket: e.bucket,
      amount: e.kind === 'withdrawal' ? -amount : amount,
      availableAfter: available,
      clearingAfter: clearing,
      reference: e.reference,
      orderId: e.orderId,
      withdrawalId: e.withdrawalId,
      description: e.description,
      releaseAt: e.releaseAt,
      createdBy: e.createdBy,
    }));
  }
}
