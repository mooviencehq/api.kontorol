import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { WalletService } from '../finance/wallet.service';
import { ReportsService } from '../reports/reports.service';
import { NotificationsService } from '../notifications/notifications.service';
import { OrdersService } from '../orders/orders.service';
import { localDate } from '../../common/dates';

interface Job {
  name: string;
  everyMs: number;
  run: () => Promise<string | void>;
}

/**
 * Background jobs. Each job takes a Postgres advisory lock, so when several
 * API instances run only one executes a given job at a time. Disable with
 * SCHEDULER_ENABLED=false (e.g. on a web-only replica).
 */
@Injectable()
export class SchedulerService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(SchedulerService.name);
  private timers: NodeJS.Timeout[] = [];
  private running = new Set<string>();

  constructor(
    private readonly dataSource: DataSource,
    private readonly wallet: WalletService,
    private readonly reports: ReportsService,
    private readonly notifications: NotificationsService,
    private readonly orders: OrdersService,
  ) {}

  private readonly jobs: Job[] = [
    { name: 'wallet.release-due', everyMs: 10 * 60_000, run: async () => `released ${await this.wallet.releaseDue()}` },
    { name: 'reports.deliver', everyMs: 5 * 60_000, run: async () => `delivered ${await this.reports.runDueSchedules()}` },
    { name: 'orders.expire-unpaid', everyMs: 30 * 60_000, run: () => this.expireUnpaidOnlineOrders() },
    { name: 'inventory.alerts', everyMs: 60 * 60_000, run: () => this.inventoryAlerts() },
    { name: 'billing.subscriptions', everyMs: 60 * 60_000, run: () => this.subscriptionLifecycle() },
  ];

  onApplicationBootstrap() {
    if (String(process.env.SCHEDULER_ENABLED ?? 'true').toLowerCase() === 'false') {
      this.logger.log('Scheduler disabled (SCHEDULER_ENABLED=false)');
      return;
    }
    this.jobs.forEach((job, index) => {
      // Stagger first runs so boot isn't a burst of queries.
      const first = setTimeout(() => void this.execute(job), 30_000 + index * 15_000);
      const every = setInterval(() => void this.execute(job), job.everyMs);
      this.timers.push(first, every);
    });
    this.logger.log(`Scheduler started with ${this.jobs.length} jobs`);
  }

  onApplicationShutdown() {
    this.timers.forEach((t) => clearTimeout(t));
  }

  /** Run a job now (used by the admin console). */
  async runNow(name: string) {
    const job = this.jobs.find((j) => j.name === name);
    if (!job) throw new Error(`Unknown job ${name}`);
    return this.execute(job);
  }

  listJobs() {
    return this.jobs.map((j) => ({ name: j.name, everyMinutes: j.everyMs / 60_000, running: this.running.has(j.name) }));
  }

  private async execute(job: Job): Promise<string | void> {
    if (this.running.has(job.name)) return;
    this.running.add(job.name);
    const runner = this.dataSource.createQueryRunner();
    try {
      await runner.connect();
      const [{ locked }] = await runner.query('SELECT pg_try_advisory_lock(hashtext($1)) AS locked', [job.name]);
      if (!locked) return;
      try {
        const result = await job.run();
        if (result) this.logger.debug(`${job.name}: ${result}`);
        return result;
      } finally {
        await runner.query('SELECT pg_advisory_unlock(hashtext($1))', [job.name]);
      }
    } catch (error) {
      this.logger.warn(`${job.name} failed: ${(error as Error).message}`);
    } finally {
      this.running.delete(job.name);
      await runner.release().catch(() => undefined);
    }
  }

  /** Online orders whose payment never completed are cancelled after 24 hours. */
  private async expireUnpaidOnlineOrders() {
    const stale: { id: string; tenantId: string }[] = await this.dataSource.query(
      `SELECT id, "tenantId" FROM orders
        WHERE channel = 'Online Store' AND status = 'pending' AND "paymentStatus" = 'unpaid'
          AND COALESCE("paymentMethod", '') NOT IN ('cod', 'cash_on_delivery')
          AND "createdAt" < NOW() - INTERVAL '24 hours'
        LIMIT 200`,
    );
    for (const order of stale) {
      await this.orders.cancel(order.id, { reason: 'Payment not completed within 24 hours' }, order.tenantId).catch(() => undefined);
    }
    return `expired ${stale.length}`;
  }

  /** One low-stock / expiry digest per business per day. */
  private async inventoryAlerts() {
    const today = localDate();
    const rows: any[] = await this.dataSource.query(
      `SELECT p."tenantId",
              COUNT(*) FILTER (WHERE p."stockQty" <= 0) AS out_of_stock,
              COUNT(*) FILTER (WHERE p."stockQty" > 0 AND p."stockQty" <= GREATEST(COALESCE(p."reorderPoint", 0), COALESCE(p."minStockQty", 0), 1)) AS low_stock,
              COUNT(*) FILTER (WHERE p."expiryDate" IS NOT NULL AND p."expiryDate" BETWEEN NOW() AND NOW() + INTERVAL '30 days') AS expiring,
              (ARRAY_AGG(p.name ORDER BY p."stockQty" ASC))[1:5] AS sample
         FROM products p
        WHERE p."isActive" IS NOT FALSE
        GROUP BY p."tenantId"
       HAVING COUNT(*) FILTER (WHERE p."stockQty" <= GREATEST(COALESCE(p."reorderPoint", 0), COALESCE(p."minStockQty", 0), 1)) > 0
           OR COUNT(*) FILTER (WHERE p."expiryDate" IS NOT NULL AND p."expiryDate" BETWEEN NOW() AND NOW() + INTERVAL '30 days') > 0`,
    );
    let sent = 0;
    for (const row of rows) {
      const already = await this.dataSource.query(
        `SELECT 1 FROM notifications WHERE "tenantId" = $1 AND type = 'inventory.digest' AND data->>'date' = $2 LIMIT 1`,
        [row.tenantId, today],
      );
      if (already.length) continue;
      const parts = [
        Number(row.out_of_stock) ? `${row.out_of_stock} out of stock` : '',
        Number(row.low_stock) ? `${row.low_stock} running low` : '',
        Number(row.expiring) ? `${row.expiring} expiring within 30 days` : '',
      ].filter(Boolean);
      await this.notifications.notify(row.tenantId, {
        type: 'inventory.digest',
        title: `Stock alert: ${parts.join(', ')}`,
        message: `Items needing attention include ${(row.sample || []).filter(Boolean).join(', ')}. Open Inventory to reorder.`,
        data: { date: today, outOfStock: Number(row.out_of_stock), lowStock: Number(row.low_stock), expiring: Number(row.expiring) },
        roles: ['inventory_officer', 'branch_manager', 'procurement_officer'],
        email: true,
      });
      sent += 1;
    }
    return `digests ${sent}`;
  }

  /**
   * Trials and paid subscriptions: remind 3 days before the end, and move the
   * business to the free Starter plan when it ends (data is kept).
   */
  private async subscriptionLifecycle() {
    const today = localDate();
    const endingSoon: any[] = await this.dataSource.query(
      `SELECT id, name, trial, plan, COALESCE(CASE WHEN trial THEN "trialEndsAt" ELSE "subscriptionEndsAt" END) AS ends
         FROM tenants
        WHERE active = true AND (
          (trial = true AND "trialEndsAt" BETWEEN NOW() AND NOW() + INTERVAL '3 days') OR
          (trial = false AND plan <> 'Starter' AND "subscriptionEndsAt" BETWEEN NOW() AND NOW() + INTERVAL '3 days'))`,
    );
    for (const t of endingSoon) {
      const dup = await this.dataSource.query(
        `SELECT 1 FROM notifications WHERE "tenantId" = $1 AND type = 'billing.ending_soon' AND data->>'date' = $2 LIMIT 1`, [t.id, today]);
      if (dup.length) continue;
      await this.notifications.notify(t.id, {
        type: 'billing.ending_soon',
        title: t.trial ? 'Your free trial ends soon' : `Your ${t.plan} plan renews soon`,
        message: `It ends on ${new Date(t.ends).toDateString()}. Go to Settings → Plan & billing to ${t.trial ? 'choose a plan' : 'renew'} and keep every feature.`,
        data: { date: today },
        email: true,
      });
    }

    const ended: any[] = await this.dataSource.query(
      `UPDATE tenants SET plan = 'Starter', trial = false, status = 'Active', "subscriptionEndsAt" = NULL
        WHERE active = true AND (
          (trial = true AND "trialEndsAt" < NOW()) OR
          (trial = false AND plan NOT IN ('Starter', 'Enterprise') AND "subscriptionEndsAt" < NOW()))
        RETURNING id, plan`,
    );
    for (const t of (Array.isArray(ended[0]) ? ended[0] : ended)) {
      await this.notifications.notify(t.id, {
        type: 'billing.downgraded',
        title: 'You are now on the free Starter plan',
        message: 'Your trial or subscription ended, so your business moved to Starter. Your data is safe. Upgrade any time from Settings → Plan & billing.',
        email: true,
      });
    }
    return `reminded ${endingSoon.length}, downgraded ${ended.length}`;
  }
}
