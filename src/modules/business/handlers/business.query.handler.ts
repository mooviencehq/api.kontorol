import { QueryHandler, IQueryHandler } from '@nestjs/cqrs';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, FindManyOptions } from 'typeorm';
import { GetBusinessQuery, GetBusinessResult } from '../queries/get-business.query';
import { Tenant, Branch } from '../../../tenant/entities/tenant.entity';
import { BusinessProfile } from '../entities/business-profile.entity';
import { User } from '../../../auth/entities/user.entity';
import { NotFoundException } from '@nestjs/common';

/**
 * CQRS Query Handler for business queries.
 * Handles GetBusinessQuery.
 */
@QueryHandler(GetBusinessQuery)
export class BusinessQueryHandler implements IQueryHandler<GetBusinessQuery, GetBusinessResult> {
  constructor(
    @InjectRepository(Tenant)
    private tenantRepo: Repository<Tenant>,

    @InjectRepository(BusinessProfile)
    private profileRepo: Repository<BusinessProfile>,

    @InjectRepository(User)
    private userRepo: Repository<User>,

    @InjectRepository(Branch)
    private branchRepo: Repository<Branch>,
  ) {}

  async execute(query: GetBusinessQuery): Promise<GetBusinessResult> {
    let tenant: Tenant | null;

    if (query.slug) {
      tenant = await this.tenantRepo.findOne({ where: { slug: query.slug } });
    } else if (query.id) {
      tenant = await this.tenantRepo.findOne({ where: { id: query.id } });
    } else {
      throw new NotFoundException('Either id or slug must be provided');
    }

    if (!tenant) {
      throw new NotFoundException('Business not found');
    }

    const profile = await this.profileRepo.findOne({ where: { tenantId: tenant.id } });

    // Get owner info if available
    let owner = undefined;
    if (tenant.ownerId) {
      const user = await this.userRepo.findOne({ where: { id: tenant.ownerId } });
      if (user) {
        owner = {
          id: user.id,
          name: `${user.firstName} ${user.lastName}`,
          email: user.email,
        };
      }
    }

    const branchCount = await this.branchRepo.count({ where: { tenantId: tenant.id } });
    const userCount = await this.userRepo.count({ where: { tenantId: tenant.id } });

    return {
      id: tenant.id,
      slug: tenant.slug,
      name: tenant.name,
      legalName: tenant.legalName || undefined,
      description: profile?.description || undefined,
      email: tenant.email || undefined,
      phone: tenant.phone || undefined,
      logoUrl: tenant.logoUrl || undefined,
      coverImageUrl: tenant.coverImageUrl || undefined,
      plan: tenant.plan as 'Starter' | 'Essentials' | 'Growth' | 'Enterprise',
      active: tenant.active,
      trial: tenant.trial,
      trialEndsAt: tenant.trialEndsAt || undefined,
      subscriptionEndsAt: tenant.subscriptionEndsAt || undefined,
      branding: tenant.branding ? JSON.parse(tenant.branding) : undefined,
      settings: tenant.settings ? JSON.parse(tenant.settings) : undefined,
      subdomain: tenant.subdomain || undefined,
      customDomain: tenant.customDomain || undefined,
      currency: tenant.currency || 'NGN',
      balance: Number(tenant.balance) || 0,
      pendingBalance: Number(tenant.pendingBalance) || 0,
      tags: tenant.tags ? JSON.parse(tenant.tags) : undefined,
      status: tenant.status || 'Active',
      ownerId: tenant.ownerId || undefined,
      owner,
      branchCount,
      userCount,
      createdAt: tenant.createdAt,
      updatedAt: tenant.updatedAt,
    };
  }
}
