import { invalidateTenantAccess } from '../common/access-cache';
import { Injectable, NotFoundException, ConflictException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, FindOptionsWhere, In } from 'typeorm';
import { Tenant, Branch, AuditLog, Notification } from './entities/tenant.entity';
import { TenantCreateDto, TenantUpdateDto } from './dto/tenant.dto';
import { v4 as uuidv4 } from 'uuid';
import { getPlanDefinition } from '../core/plans/plans';

@Injectable()
export class TenantService {
  constructor(
    @InjectRepository(Tenant)
    private tenantRepo: Repository<Tenant>,

    @InjectRepository(Branch)
    private branchRepo: Repository<Branch>,

    @InjectRepository(AuditLog)
    private auditLogRepo: Repository<AuditLog>,

    @InjectRepository(Notification)
    private notificationRepo: Repository<Notification>,
  ) {}

  /**
   * Find tenant by slug (for subdomain routing)
   */
  async findBySlug(slug: string): Promise<Tenant | null> {
    return this.tenantRepo.findOne({ where: { slug } });
  }

  /**
   * Find tenant by ID
   */
  async findById(id: string): Promise<Tenant | null> {
    return this.tenantRepo.findOne({ where: { id } });
  }

  /**
   * Find tenant with relations (users, branches)
   */
  async findByIdWithRelations(id: string): Promise<Tenant | null> {
    return this.tenantRepo.findOne({
      where: { id },
      relations: ['users', 'branches', 'owner'],
    });
  }

  /**
   * List tenants with pagination
   */
  async list(
    options: {
      page?: number;
      limit?: number;
      status?: string;
      plan?: string;
      search?: string;
    } = {},
  ): Promise<{ tenants: Tenant[]; total: number; page: number; limit: number }> {
    const { page = 1, limit = 20, status, plan, search } = options;
    const where: FindOptionsWhere<Tenant> = {};

    if (status) {
      where.status = status;
    }

    if (plan) {
      where.plan = plan;
    }

    if (search) {
      // Full-text search on name
      where.name = search;
    }

    const [tenants, total] = await this.tenantRepo.findAndCount({
      where,
      relations: ['owner'],
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    return { tenants, total, page, limit };
  }

  /**
   * Get tenant count by status
   */
  async getTenantCountByStatus(status?: string): Promise<{ status: string; count: number }[]> {
    const statuses = status ? [status] : ['active', 'trial', 'suspended', 'pending_verification'];

    const counts: { status: string; count: number }[] = [];

    for (const s of statuses) {
      const count = await this.tenantRepo.count({ where: { status: s } });
      counts.push({ status: s, count });
    }

    return counts;
  }

  /**
   * Create a new tenant
   */
  async create(dto: TenantCreateDto): Promise<Tenant> {
    // Check if slug already exists
    const existing = await this.findBySlug(dto.slug);
    if (existing) {
      throw new ConflictException(`Tenant with slug '${dto.slug}' already exists`);
    }

    const tenant = (this.tenantRepo as any).create({
      ...dto,
      slug: dto.slug.toLowerCase().replace(/[^a-z0-9-]/g, '-'),
    });

    const saved = await this.tenantRepo.save(tenant);

    // Log audit
    await this.logAction(
      saved.id,
      dto.ownerId || 'system',
      'TENANT_CREATED',
      'tenant',
      saved.id,
      `Created tenant: ${saved.name}`,
    );

    return this.findByIdWithRelations(saved.id);
  }

  /**
   * Update tenant
   */
  async update(id: string, dto: TenantUpdateDto, userId?: string): Promise<Tenant> {
    const tenant = await this.findById(id);
    if (!tenant) {
      throw new NotFoundException(`Tenant not found`);
    }

    const updates: Partial<Tenant> = {};

    if (dto.name !== undefined) updates.name = dto.name;
    if (dto.legalName !== undefined) updates.legalName = dto.legalName;
    if (dto.description !== undefined) updates.description = dto.description;
    if (dto.email !== undefined) updates.email = dto.email;
    if (dto.phone !== undefined) updates.phone = dto.phone;
    if (dto.logoUrl !== undefined) updates.logoUrl = dto.logoUrl;
    if (dto.coverImageUrl !== undefined) updates.coverImageUrl = dto.coverImageUrl;
    if (dto.plan !== undefined) updates.plan = dto.plan;
    if (dto.active !== undefined) updates.active = dto.active;
    if (dto.trial !== undefined) updates.trial = dto.trial;
    if (dto.trialEndsAt !== undefined) updates.trialEndsAt = dto.trialEndsAt;
    if (dto.subscriptionEndsAt !== undefined) updates.subscriptionEndsAt = dto.subscriptionEndsAt;
    if (dto.branding !== undefined) updates.branding = JSON.stringify(dto.branding);
    if (dto.settings !== undefined) updates.settings = JSON.stringify(dto.settings);
    if (dto.subdomain !== undefined) updates.subdomain = dto.subdomain;
    if (dto.customDomain !== undefined) updates.customDomain = dto.customDomain;
    if (dto.currency !== undefined) updates.currency = dto.currency;
    // Wallet balances are only changed through the wallet ledger, never set directly.
    if (dto.tags !== undefined) updates.tags = JSON.stringify(dto.tags);
    if (dto.status !== undefined) updates.status = dto.status;
    if (dto.ownerId !== undefined) updates.ownerId = dto.ownerId;

    await this.tenantRepo.update(id, updates);
    invalidateTenantAccess(id);

    const updated = await this.findByIdWithRelations(id);

    // Log audit
    if (userId) {
      await this.logAction(
        id,
        userId,
        'TENANT_UPDATED',
        'tenant',
        id,
        `Updated tenant: ${updated.name}`,
        dto,
      );
    }

    return updated;
  }

  /**
   * Suspend a tenant
   */
  async suspend(id: string, userId?: string): Promise<Tenant> {
    const tenant = await this.update(id, { active: false, status: 'suspended' }, userId);
    return tenant;
  }

  /**
   * Activate a tenant
   */
  async activate(id: string, userId?: string): Promise<Tenant> {
    const tenant = await this.update(id, { active: true, status: 'active' }, userId);
    return tenant;
  }

  /**
   * Delete a tenant (soft delete - mark as inactive)
   */
  async archive(id: string, userId?: string): Promise<void> {
    await this.suspend(id, userId);
  }

  /**
   * Find branch by ID
   */
  async findBranchById(id: string): Promise<Branch | null> {
    return this.branchRepo.findOne({ where: { id } });
  }

  /**
   * List branches for a tenant
   */
  async listBranches(tenantId: string): Promise<Branch[]> {
    return this.branchRepo.find({ where: { tenantId }, order: { name: 'ASC' } });
  }

  /**
   * Create a branch
   */
  async createBranch(tenantId: string, dto: { name: string; address?: string; city?: string; state?: string; country?: string; phone?: string; email?: string; isPrimary?: boolean }): Promise<Branch> {
    const tenant = await this.tenantRepo.findOne({ where: { id: tenantId } });
    if (!tenant) {
      throw new NotFoundException('Business not found');
    }

    const plan = getPlanDefinition(tenant.plan);
    const currentCount = await this.branchRepo.count({ where: { tenantId } });
    if (plan.limits.branches !== null && currentCount >= plan.limits.branches) {
      throw new ForbiddenException(
        `The ${plan.name} plan allows ${plan.limits.branches} outlet${plan.limits.branches === 1 ? '' : 's'}. Upgrade your plan to add more.`,
      );
    }

    const branch = (this.branchRepo as any).create({
      tenantId,
      ...dto,
      isPrimary: currentCount === 0 ? true : Boolean(dto.isPrimary),
    });

    const saved = await this.branchRepo.save(branch);
    invalidateTenantAccess(branch.tenantId);

    if (saved.isPrimary) {
      await this.branchRepo.update(
        { tenantId, isPrimary: true } as any,
        { isPrimary: false } as any,
      );
      await this.branchRepo.update(saved.id, { isPrimary: true } as any);
      saved.isPrimary = true;
    }

    const owner = (await this.findById(tenantId))?.ownerId;
    await this.logAction(
      tenantId,
      owner,
      'BRANCH_CREATED',
      'branch',
      saved.id,
      `Created branch: ${saved.name}`,
    );

    return saved;
  }

  /**
   * Update a branch
   */
  async updateBranch(id: string, dto: Partial<Branch>): Promise<Branch> {
    const branch = await this.findBranchById(id);
    if (!branch) {
      throw new NotFoundException(`Branch not found`);
    }

    await this.branchRepo.update(id, dto);
    return this.branchRepo.findOne({ where: { id } });
  }

  /**
   * Delete a branch
   */
  async deleteBranch(id: string): Promise<void> {
    await this.branchRepo.delete(id);
  }

  /**
   * Add audit log entry
   */
  async logAction(
    tenantId: string,
    userId: string,
    action: string,
    entityType: string,
    entityId?: string,
    description?: string,
    changes?: Record<string, any>,
    ipAddress?: string,
    userAgent?: string,
    success?: boolean,
  ): Promise<AuditLog> {
    const log = (this.auditLogRepo as any).create({
      tenantId,
      userId,
      action,
      entityType,
      entityId,
      description,
      changes: changes ? JSON.stringify(changes) : null,
      ipAddress,
      userAgent,
      success: success !== undefined ? success : true,
    });

    return this.auditLogRepo.save(log);
  }

  /**
   * Get audit logs for a tenant with pagination
   */
  async getAuditLogs(
    tenantId: string,
    options: { page?: number; limit?: number; action?: string; userId?: string; startDate?: Date; endDate?: Date } = {},
  ): Promise<{ logs: AuditLog[]; total: number; page: number; limit: number }> {
    const { page = 1, limit = 50, action, userId, startDate, endDate } = options;

    const where: FindOptionsWhere<AuditLog> = { tenantId };

    if (action) where.action = action;
    if (userId) where.userId = userId;
    if (startDate) where.createdAt = startDate;
    if (endDate) where.createdAt = endDate;

    const [logs, total] = await this.auditLogRepo.findAndCount({
      where,
      relations: ['user'],
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    return { logs, total, page, limit };
  }

  /**
   * Create a notification for a user or all users in a tenant
   */
  async createNotification(
    tenantId: string,
    dto: {
      userId?: string;
      type: string;
      title: string;
      message: string;
      data?: Record<string, any>;
      sendEmail?: boolean;
    },
  ): Promise<Notification> {
    const notif = (this.notificationRepo as any).create({
      tenantId,
      userId: dto.userId,
      type: dto.type,
      title: dto.title,
      message: dto.message,
      data: dto.data ? JSON.stringify(dto.data) : null,
      sendEmail: dto.sendEmail !== false,
    });

    return this.notificationRepo.save(notif);
  }

  /**
   * Get unread notification count for a user
   */
  async getUnreadCount(userId: string, tenantId: string): Promise<number> {
    return this.notificationRepo.count({
      where: { userId, tenantId, read: false },
    });
  }

  /**
   * Mark notification as read
   */
  async markAsRead(id: string): Promise<void> {
    await this.notificationRepo.update(id, { read: true });
  }

  /**
   * Mark all notifications as read for a user
   */
  async markAllAsRead(userId: string, tenantId: string): Promise<void> {
    await this.notificationRepo.update(
      { userId, tenantId, read: false },
      { read: true },
    );
  }

  /**
   * Get notifications for a user with pagination
   */
  async getNotifications(
    userId: string,
    tenantId: string,
    options: { page?: number; limit?: number; unreadOnly?: boolean } = {},
  ): Promise<{ notifications: Notification[]; total: number; page: number; limit: number }> {
    const { page = 1, limit = 20, unreadOnly = false } = options;

    const where: FindOptionsWhere<Notification> = { userId, tenantId };

    if (unreadOnly) {
      where.read = false;
    }

    const [notifications, total] = await this.notificationRepo.findAndCount({
      where,
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    return { notifications, total, page, limit };
  }

  /**
   * Generate a unique slug for a tenant
   */
  generateSlug(name: string): string {
    const base = name
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .replace(/\s+/g, '-')
      .substring(0, 50);

    // Ensure uniqueness by appending random string if needed
    const unique = uuidv4().substring(0, 4);
    return `${base}-${unique}`;
  }
}
