import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { CreateBusinessCommand } from './commands/create-business.command';
import { GetBusinessQuery } from './queries/get-business.query';
import { CreateBusinessResult, BusinessCreatedEvent } from './commands/create-business.command';
import { GetBusinessResult } from './queries/get-business.query';
import { UpdateBusinessDto } from './dto/create-business.dto';
import { Tenant } from '../../tenant/entities/tenant.entity';
import { BusinessProfile } from './entities/business-profile.entity';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

@Injectable()
export class BusinessService {
  constructor(
    private commandDispatcher: CommandBus,
    private queryDispatcher: QueryBus,
    @InjectRepository(Tenant)
    private tenantRepo: Repository<Tenant>,
    @InjectRepository(BusinessProfile)
    private profileRepo: Repository<BusinessProfile>,
  ) {}

  /**
   * Create a new business using CQRS command
   */
  async createBusiness(command: CreateBusinessCommand): Promise<CreateBusinessResult> {
    return this.commandDispatcher.execute(command);
  }

  /**
   * Get business by ID or slug using CQRS query
   */
  async getBusiness(id?: string, slug?: string): Promise<GetBusinessResult> {
    return this.queryDispatcher.execute(new GetBusinessQuery(id, slug));
  }

  /**
   * Update business settings
   */
  async updateSettings(
    tenantId: string,
    settings: UpdateBusinessDto,
    userId?: string,
  ): Promise<Tenant> {
    const tenant = await this.tenantRepo.findOne({ where: { id: tenantId } });
    if (!tenant) {
      throw new NotFoundException('Business not found');
    }

    const updates: Partial<Tenant> = {};

    if (settings.name !== undefined) updates.name = settings.name;
    if (settings.legalName !== undefined) updates.legalName = settings.legalName;
    if (settings.description !== undefined) {
      const profile = await this.profileRepo.findOne({ where: { tenantId } });
      if (profile) {
        profile.description = settings.description;
        await this.profileRepo.save(profile);
      }
    }
    if (settings.email !== undefined) updates.email = settings.email;
    if (settings.phone !== undefined) updates.phone = settings.phone;
    if (settings.logoUrl !== undefined) updates.logoUrl = settings.logoUrl;
    if (settings.coverImageUrl !== undefined) updates.coverImageUrl = settings.coverImageUrl;
    if (settings.plan !== undefined) updates.plan = settings.plan;
    if (settings.status !== undefined) updates.status = settings.status;
    if (settings.branding !== undefined) updates.branding = JSON.stringify(settings.branding);
    if (settings.taxSettings !== undefined) {
      const profile = await this.profileRepo.findOne({ where: { tenantId } });
      if (profile) {
        profile.metadata = JSON.stringify({ ...JSON.parse(profile.metadata || '{}'), taxSettings: settings.taxSettings });
        await this.profileRepo.save(profile);
      }
    }
    if (settings.receiptSettings !== undefined) {
      const profile = await this.profileRepo.findOne({ where: { tenantId } });
      if (profile) {
        profile.metadata = JSON.stringify({ ...JSON.parse(profile.metadata || '{}'), receiptSettings: settings.receiptSettings });
        await this.profileRepo.save(profile);
      }
    }
    if (settings.posSettings !== undefined) {
      const profile = await this.profileRepo.findOne({ where: { tenantId } });
      if (profile) {
        profile.metadata = JSON.stringify({ ...JSON.parse(profile.metadata || '{}'), posSettings: settings.posSettings });
        await this.profileRepo.save(profile);
      }
    }

    await this.tenantRepo.update(tenantId, updates);
    return this.tenantRepo.findOne({ where: { id: tenantId } });
  }

  /**
   * Get business profile
   */
  async getProfile(tenantId: string): Promise<BusinessProfile> {
    const profile = await this.profileRepo.findOne({ where: { tenantId } });
    if (!profile) {
      throw new NotFoundException('Business profile not found');
    }
    return profile;
  }

  /**
   * Update business profile
   */
  async updateProfile(tenantId: string, data: Partial<BusinessProfile>, userId?: string): Promise<BusinessProfile> {
    const profile = await this.profileRepo.findOne({ where: { tenantId } });
    if (!profile) {
      throw new NotFoundException('Business profile not found');
    }

    Object.assign(profile, data);
    profile.updatedBy = userId;

    return this.profileRepo.save(profile);
  }

  /**
   * Get all businesses (admin only)
   */
  async listAll(): Promise<Tenant[]> {
    return this.tenantRepo.find({
      order: { createdAt: 'DESC' },
      relations: ['owner'],
    });
  }

  /**
   * Get business counts by status
   */
  async getCountsByStatus(): Promise<Record<string, number>> {
    const statuses = ['Active', 'Trial', 'Suspended', 'Pending verification'];
    const counts: Record<string, number> = {};

    for (const status of statuses) {
      counts[status] = await this.tenantRepo.count({ where: { status } });
    }

    return counts;
  }

  /**
   * Activate or suspend a business
   */
  async setStatus(tenantId: string, status: 'Active' | 'Suspended' | 'Trial' | 'Pending verification'): Promise<Tenant> {
    const tenant = await this.tenantRepo.findOne({ where: { id: tenantId } });
    if (!tenant) {
      throw new NotFoundException('Business not found');
    }

    tenant.status = status;
    if (status === 'Active') {
      tenant.active = true;
    } else if (status === 'Suspended') {
      tenant.active = false;
    }

    return this.tenantRepo.save(tenant);
  }

  /**
   * Trigger business created event (for event handlers)
   */
  async emitBusinessCreatedEvent(event: BusinessCreatedEvent): Promise<void> {
    // In production, emit via CQRS event bus
    console.log(`Event emitted: BusinessCreated - ${event.slug}`);
  }
}
