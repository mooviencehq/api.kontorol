import { invalidateTenantAccess } from '../../common/access-cache';
import { Injectable, NotFoundException, ConflictException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { Tenant } from '../../tenant/entities/tenant.entity';
import { User } from '../../auth/entities/user.entity';
import { SupportTicket } from './entities';
import { ProductCategory } from '../../modules/product/entities/product-category.entity';
import { Product } from '../../modules/product/entities/product.entity';

@Injectable()
export class PlatformAdminService {
  constructor(
    @InjectRepository(Tenant) private tenantRepo: Repository<Tenant>,
    @InjectRepository(User) private userRepo: Repository<User>,
    @InjectRepository(SupportTicket) private ticketRepo: Repository<SupportTicket>,
    @InjectRepository(ProductCategory) private categoryRepo: Repository<ProductCategory>,
    @InjectRepository(Product) private productRepo: Repository<Product>,
  ) {}

  private slugify(value: string): string {
    return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }

  async listCategories(query: any = {}): Promise<any> {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 50));
    const qb = this.categoryRepo.createQueryBuilder('c');
    const [rows, total] = await qb.skip((page - 1) * limit).take(limit).getManyAndCount();
    const mapped = await Promise.all(rows.map(async (c: any) => {
      const tenant = await this.tenantRepo.findOne({ where: { id: c.tenantId } });
      const productCount = await this.productRepo.count({ where: { categoryId: c.id } });
      return {
        id: c.id,
        tenantId: c.tenantId,
        tenantName: tenant?.name ?? tenant?.slug ?? c.tenantId,
        name: c.name,
        slug: c.slug,
        description: c.description,
        imageUrl: c.imageUrl,
        sortOrder: c.sortOrder,
        productCount,
        updatedAt: c.updatedAt,
      };
    }));
    return { items: mapped, total, page, limit, totalPages: Math.ceil(total / limit) || 1 };
  }

  async createCategory(dto: any): Promise<any> {
    const tenantId = dto?.tenantId;
    if (!tenantId) throw new ForbiddenException('Business tenant is required');
    const name = String(dto?.name ?? '').trim();
    if (!name) throw new ForbiddenException('Category name is required');
    const slug = (dto?.slug ? String(dto.slug).trim() : this.slugify(name)) || this.slugify(name);
    const existing = await this.categoryRepo.findOne({ where: { tenantId, slug } });
    if (existing) throw new ConflictException(`Category with slug '${slug}' already exists`);
    const category = this.categoryRepo.create({
      tenantId,
      name,
      slug,
      description: dto?.description,
      imageUrl: dto?.imageUrl,
      sortOrder: Number(dto?.sortOrder ?? 0),
    });
    const saved = await this.categoryRepo.save(category);
    return { ...saved, tenantName: (await this.tenantRepo.findOne({ where: { id: tenantId } }))?.name };
  }

  async updateCategory(id: string, dto: any): Promise<any> {
    const category = await this.categoryRepo.findOne({ where: { id } });
    if (!category) throw new NotFoundException('Category not found');
    if (dto?.name !== undefined) category.name = String(dto.name).trim();
    if (dto?.slug !== undefined) category.slug = String(dto.slug).trim();
    if (dto?.description !== undefined) category.description = dto.description;
    if (dto?.imageUrl !== undefined) category.imageUrl = dto.imageUrl;
    if (dto?.sortOrder !== undefined) category.sortOrder = Number(dto.sortOrder);
    const saved = await this.categoryRepo.save(category);
    const tenant = await this.tenantRepo.findOne({ where: { id: saved.tenantId } });
    return { ...saved, tenantName: tenant?.name };
  }

  async deleteCategory(id: string): Promise<void> {
    const category = await this.categoryRepo.findOne({ where: { id } });
    if (!category) throw new NotFoundException('Category not found');
    const productCount = await this.productRepo.count({ where: { categoryId: id } });
    if (productCount > 0) throw new ConflictException('Remove or reassign products in this category before deleting it');
    await this.categoryRepo.delete(id);
  }

  // ─── Tenants ─────────────────────────────────────────────────────────

  async listTenants(query: any = {}): Promise<any> {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;

    const qb = this.tenantRepo.createQueryBuilder('t');
    if (query.status) qb.andWhere('t.status = :status', { status: query.status });
    if (query.plan) qb.andWhere('t.plan = :plan', { plan: query.plan });
    if (query.active !== undefined) qb.andWhere('t.active = :active', { active: query.active === 'true' || query.active === true });
    if (query.search) {
      qb.andWhere('(LOWER(t.name) LIKE :s OR LOWER(t.slug) LIKE :s OR LOWER(t.email) LIKE :s)', {
        s: `%${String(query.search).toLowerCase()}%`,
      });
    }

    const [items, total] = await qb
      .orderBy('t.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return { items, total, page, limit, totalPages: Math.ceil(total / limit) || 1 };
  }

  async listUsers(query: any = {}): Promise<any> {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const qb = this.userRepo.createQueryBuilder('user')
      .leftJoin('user.tenant', 'tenant')
      .select([
        'user.id',
        'user.email',
        'user.firstName',
        'user.lastName',
        'user.roles',
        'user.emailVerified',
        'user.mfaEnabled',
        'user.suspended',
        'user.tenantId',
        'user.createdAt',
        'user.lastLoginAt',
        'tenant.id',
        'tenant.name',
      ]);

    if (query.search) {
      const search = `%${String(query.search).trim().toLowerCase()}%`;
      qb.andWhere(
        '(LOWER(user.email) LIKE :search OR LOWER(user.firstName) LIKE :search OR LOWER(user.lastName) LIKE :search OR LOWER(tenant.name) LIKE :search)',
        { search },
      );
    }

    const [users, total] = await qb
      .orderBy('user.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    const items = users.map((user) => ({
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      roles: user.roles,
      emailVerified: user.emailVerified,
      mfaEnabled: user.mfaEnabled,
      suspended: user.suspended,
      tenantId: user.tenantId,
      tenantName: user.tenant?.name ?? null,
      createdAt: user.createdAt,
      lastLoginAt: user.lastLoginAt,
    }));

    return { items, total, page, limit, totalPages: Math.ceil(total / limit) || 1 };
  }

  async getTenant(id: string): Promise<any> {
    const tenant = await this.tenantRepo.findOne({ where: { id } as any });
    if (!tenant) throw new NotFoundException(`Tenant ${id} not found`);

    const [userCount, branchCount, ticketCount] = await Promise.all([
      this.userRepo.count({ where: { tenantId: id } as any }),
      this.tenantRepo.manager
        ? this.tenantRepo.manager.getRepository('branches').count({ where: { tenantId: id } })
        .catch(() => 0)
        : 0,
      this.ticketRepo.count({ where: { tenantId: id } as any }),
    ]);

    return { ...tenant, userCount, branchCount, ticketCount };
  }

  async suspendTenant(id: string, dto: any = {}): Promise<any> {
    const tenant = await this.tenantRepo.findOne({ where: { id } as any });
    if (!tenant) throw new NotFoundException(`Tenant ${id} not found`);

    tenant.active = false;
    tenant.status = 'Suspended';
    const saved = await this.tenantRepo.save(tenant);
    invalidateTenantAccess(tenant.id);
    return { record: saved };
  }

  async activateTenant(id: string, dto: any = {}): Promise<any> {
    const tenant = await this.tenantRepo.findOne({ where: { id } as any });
    if (!tenant) throw new NotFoundException(`Tenant ${id} not found`);

    tenant.active = true;
    tenant.status = tenant.trial ? 'Trial' : 'Active';
    const saved = await this.tenantRepo.save(tenant);
    invalidateTenantAccess(tenant.id);
    return { record: saved };
  }

  async platformStats(query: any = {}): Promise<any> {
    const [totalTenants, activeTenants, suspendedTenants, trialTenants, totalUsers, totalTickets, openTickets] = await Promise.all([
      this.tenantRepo.count(),
      this.tenantRepo.count({ where: { active: true } as any }),
      this.tenantRepo.count({ where: { status: 'suspended' } as any }),
      this.tenantRepo.count({ where: { trial: true } as any }),
      this.userRepo.count(),
      this.ticketRepo.count(),
      this.ticketRepo.count({ where: { status: 'open' } as any }),
    ]);

    return {
      tenants: { total: totalTenants, active: activeTenants, suspended: suspendedTenants, trial: trialTenants },
      users: { total: totalUsers },
      supportTickets: { total: totalTickets, open: openTickets },
      generatedAt: new Date().toISOString(),
    };
  }

  async analytics(): Promise<any> {
    const now = new Date();
    const last30Days = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const previous30Days = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);
    const [totalTenants, activeTenants, trialTenants, suspendedTenants, totalUsers, activeUsers, suspendedUsers,
      totalTickets, ticketStatuses, newTenants, priorNewTenants, newUsers, priorNewUsers] = await Promise.all([
      this.tenantRepo.count(),
      this.tenantRepo.count({ where: { active: true } as any }),
      this.tenantRepo.count({ where: { trial: true } as any }),
      this.tenantRepo.count({ where: { status: 'suspended' } as any }),
      this.userRepo.count(),
      this.userRepo.count({ where: { suspended: false } as any }),
      this.userRepo.count({ where: { suspended: true } as any }),
      this.ticketRepo.count(),
      this.ticketRepo.createQueryBuilder('ticket')
        .select('ticket.status', 'status')
        .addSelect('COUNT(ticket.id)', 'count')
        .groupBy('ticket.status')
        .getRawMany(),
      this.tenantRepo.createQueryBuilder('tenant')
        .where('tenant.createdAt >= :since', { since: last30Days }).getCount(),
      this.tenantRepo.createQueryBuilder('tenant')
        .where('tenant.createdAt >= :from AND tenant.createdAt < :to', { from: previous30Days, to: last30Days }).getCount(),
      this.userRepo.createQueryBuilder('user')
        .where('user.createdAt >= :since', { since: last30Days }).getCount(),
      this.userRepo.createQueryBuilder('user')
        .where('user.createdAt >= :from AND user.createdAt < :to', { from: previous30Days, to: last30Days }).getCount(),
    ]);

    const ticketsByStatus = Object.fromEntries(
      ticketStatuses.map((row: { status: string; count: string }) => [row.status || 'unknown', Number(row.count)]),
    );

    return {
      tenants: {
        total: totalTenants,
        active: activeTenants,
        trial: trialTenants,
        suspended: suspendedTenants,
        createdLast30Days: newTenants,
        createdPrevious30Days: priorNewTenants,
      },
      users: {
        total: totalUsers,
        active: activeUsers,
        suspended: suspendedUsers,
        createdLast30Days: newUsers,
        createdPrevious30Days: priorNewUsers,
      },
      supportTickets: {
        total: totalTickets,
        open: ticketsByStatus.open ?? 0,
        byStatus: ticketsByStatus,
      },
      generatedAt: now.toISOString(),
    };
  }

  // ─── Support tickets ────────────────────────────────────────────────

  async findAll(query: any = {}): Promise<any> {
    return this.listTickets(query);
  }

  async findOne(id: string): Promise<SupportTicket> {
    const rec = await this.ticketRepo.findOne({ where: { id } as any });
    if (!rec) throw new NotFoundException(`Support ticket ${id} not found`);
    return rec;
  }

  async create(dto: any, tenantId?: string): Promise<SupportTicket> {
    const rec = this.ticketRepo.create({
      id: uuidv4(),
      tenantId: dto.tenantId || tenantId,
      branchId: dto.branchId,
      subject: dto.subject,
      description: dto.description,
      priority: dto.priority || 'medium',
      status: dto.status || 'open',
      createdBy: dto.createdBy,
    } as any);
    return this.ticketRepo.save(rec as any);
  }

  async update(id: string, dto: any): Promise<SupportTicket> {
    const rec = await this.findOne(id);
    const editable = ['subject', 'description', 'priority', 'status', 'tenantId', 'branchId'];
    for (const key of editable) {
      if (dto[key] !== undefined) (rec as any)[key] = dto[key];
    }
    return this.ticketRepo.save(rec as any);
  }

  async remove(id: string): Promise<void> {
    const rec = await this.findOne(id);
    await this.ticketRepo.remove(rec);
  }

  async listTickets(query: any = {}): Promise<any> {
    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;
    const where: any = {};
    if (query.tenantId) where.tenantId = query.tenantId;
    if (query.status) where.status = query.status;
    if (query.priority) where.priority = query.priority;

    const [items, total] = await this.ticketRepo.findAndCount({
      where,
      skip: (page - 1) * limit,
      take: limit,
      order: { createdAt: 'DESC' } as any,
    });
    return { items, total, page, limit, totalPages: Math.ceil(total / limit) || 1 };
  }

  async createTicket(dto: any, tenantId?: string): Promise<any> {
    return this.create(dto, tenantId);
  }

  async updateTicket(id: string, dto: any, tenantId?: string): Promise<any> {
    return this.update(id, dto);
  }
}
