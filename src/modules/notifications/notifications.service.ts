import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, In, Repository } from 'typeorm';
import { Notification, Tenant } from '../../tenant/entities/tenant.entity';
import { User } from '../../auth/entities/user.entity';
import { EmailService } from '../../integrations/email/email.service';

export interface NotifyInput {
  type: string;
  title: string;
  message: string;
  data?: Record<string, any>;
  /** Send to one user. Omit to notify the business (owner + listed roles). */
  userId?: string;
  /** When notifying the business, also include users holding these roles. */
  roles?: string[];
  /** Also email the recipients (best effort). */
  email?: boolean;
}

/**
 * In-app (and optional email) notifications. A row with no userId is a
 * business-wide notification shown to everyone in the tenant; per-user rows
 * are created when a specific person must act.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectRepository(Notification) private readonly repo: Repository<Notification>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Tenant) private readonly tenants: Repository<Tenant>,
    private readonly email: EmailService,
  ) {}

  /** Never throws: a failed notification must not break the business action. */
  async notify(tenantId: string, input: NotifyInput): Promise<void> {
    try {
      await this.repo.save(this.repo.create({
        tenantId,
        userId: input.userId || (null as any),
        type: input.type,
        title: input.title.slice(0, 255),
        message: input.message,
        data: input.data ? (input.data as any) : null,
        sendEmail: Boolean(input.email),
      }));
      if (input.email) await this.emailRecipients(tenantId, input);
    } catch (error) {
      this.logger.warn(`Notification ${input.type} for ${tenantId} failed: ${(error as Error).message}`);
    }
  }

  private async emailRecipients(tenantId: string, input: NotifyInput) {
    const recipients = new Set<string>();
    if (input.userId) {
      const user = await this.users.findOne({ where: { id: input.userId } });
      if (user?.email) recipients.add(user.email);
    } else {
      const tenant = await this.tenants.findOne({ where: { id: tenantId } });
      const owner = tenant?.ownerId ? await this.users.findOne({ where: { id: tenant.ownerId } }) : null;
      if (owner?.email) recipients.add(owner.email);
      else if (tenant?.email) recipients.add(tenant.email);
      if (input.roles?.length) {
        const staff = await this.users.find({ where: { tenantId } });
        for (const member of staff) {
          if (member.email && !member.suspended && (member.roles || []).some((r: string) => input.roles!.includes(r))) {
            recipients.add(member.email);
          }
        }
      }
    }
    if (!recipients.size || (await this.email.getConfigurationError())) return;
    const from = await this.email.getEffectiveSender();
    const html = `<div style="font-family:Arial,sans-serif;max-width:560px">
      <h2 style="color:#3b1f6e;margin:0 0 12px">${escapeHtml(input.title)}</h2>
      <p style="color:#333;line-height:1.5">${escapeHtml(input.message)}</p>
      <p style="color:#888;font-size:12px;margin-top:24px">Kontorol notification</p></div>`;
    await Promise.all([...recipients].map((to) =>
      this.email.send({ to, from, subject: input.title, html, text: `${input.title}\n\n${input.message}` } as any)
        .catch((error: Error) => this.logger.warn(`Email to ${to} failed: ${error.message}`)),
    ));
  }

  async listForUser(user: { userId: string; tenantId: string }, page = 1, limit = 20, unreadOnly = false) {
    const qb = this.repo.createQueryBuilder('n')
      .where('n.tenantId = :tenantId', { tenantId: user.tenantId })
      .andWhere(new Brackets((w) => w.where('n.userId = :userId', { userId: user.userId }).orWhere('n.userId IS NULL')))
      .orderBy('n.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);
    if (unreadOnly) qb.andWhere('n.read = false');
    const [items, total] = await qb.getManyAndCount();
    const unread = await this.unreadCount(user);
    return { items, total, page, limit, unread };
  }

  async unreadCount(user: { userId: string; tenantId: string }) {
    return this.repo.createQueryBuilder('n')
      .where('n.tenantId = :tenantId AND n.read = false', { tenantId: user.tenantId })
      .andWhere(new Brackets((w) => w.where('n.userId = :userId', { userId: user.userId }).orWhere('n.userId IS NULL')))
      .getCount();
  }

  async markRead(user: { userId: string; tenantId: string }, ids: string[]) {
    if (!ids.length) return;
    await this.repo.createQueryBuilder().update(Notification).set({ read: true })
      .where({ id: In(ids), tenantId: user.tenantId })
      .andWhere(new Brackets((w) => w.where('"userId" = :userId', { userId: user.userId }).orWhere('"userId" IS NULL')))
      .execute();
  }

  async markAllRead(user: { userId: string; tenantId: string }) {
    await this.repo.createQueryBuilder().update(Notification).set({ read: true })
      .where('"tenantId" = :tenantId AND read = false', { tenantId: user.tenantId })
      .andWhere(new Brackets((w) => w.where('"userId" = :userId', { userId: user.userId }).orWhere('"userId" IS NULL')))
      .execute();
  }
}

function escapeHtml(value: string) {
  return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}
