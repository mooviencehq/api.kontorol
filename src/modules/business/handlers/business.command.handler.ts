import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CreateBusinessCommand, CreateBusinessResult, BusinessCreatedEvent } from '../commands/create-business.command';
import { GetBusinessQuery, GetBusinessResult } from '../queries/get-business.query';
import { Tenant } from '../../../tenant/entities/tenant.entity';
import { BusinessProfile } from '../entities/business-profile.entity';
import { AuditLog } from '../../../tenant/entities/tenant.entity';
import { v4 as uuidv4 } from 'uuid';
import { ConflictException, NotFoundException } from '@nestjs/common';

/**
 * CQRS Command Handler for business operations.
 * Handles CreateBusinessCommand.
 */
@CommandHandler(CreateBusinessCommand)
export class BusinessCommandHandler implements ICommandHandler<CreateBusinessCommand, CreateBusinessResult> {
  constructor(
    @InjectRepository(Tenant)
    private tenantRepo: Repository<Tenant>,

    @InjectRepository(BusinessProfile)
    private profileRepo: Repository<BusinessProfile>,

    @InjectRepository(AuditLog)
    private auditLogRepo: Repository<AuditLog>,
  ) {}

  async execute(command: CreateBusinessCommand): Promise<CreateBusinessResult> {
    // Check if slug already exists
    const existing = await this.tenantRepo.findOne({ where: { slug: command.slug } });
    if (existing) {
      throw new ConflictException(`Business with slug '${command.slug}' already exists`);
    }

    // Generate tenant ID
    const tenantId = uuidv4();

    // Create tenant
    const tenant = (this.tenantRepo as any).create({
      id: tenantId,
      slug: command.slug,
      name: command.name,
      legalName: command.legalName,
      email: command.email,
      phone: command.phone,
      logoUrl: command.logoUrl,
      coverImageUrl: command.coverImageUrl,
      plan: command.plan,
      status: command.status,
      ownerId: command.ownerId,
      active: true,
      trial: command.status === 'Trial',
      branchCount: command.branchCount,
    });

    const savedTenant = await this.tenantRepo.save(tenant);

    // Create business profile
    const profile = (this.profileRepo as any).create({
      tenantId: savedTenant.id,
      name: savedTenant.name,
      legalName: savedTenant.legalName,
      description: '',
      email: savedTenant.email,
      phone: savedTenant.phone,
      logoUrl: savedTenant.logoUrl,
      updatedBy: command.ownerId,
    });

    await this.profileRepo.save(profile);

    // Log audit
    await this.auditLogRepo.save({
      id: uuidv4(),
      tenantId: savedTenant.id,
      userId: command.ownerId || 'system',
      action: 'TENANT_CREATED',
      entityType: 'tenant',
      entityId: savedTenant.id,
      description: `Created business: ${savedTenant.name}`,
      changes: JSON.stringify({
        slug: command.slug,
        name: command.name,
        plan: command.plan,
        status: command.status,
      }),
      success: true,
      createdAt: new Date(),
    });

    // Emit event
    const event = new BusinessCreatedEvent(
      savedTenant.id,
      savedTenant.slug,
      savedTenant.name,
      savedTenant.plan,
      command.ownerId || '',
      new Date(),
    );
    this.handle(event);

    return {
      tenantId: savedTenant.id,
      slug: savedTenant.slug,
      name: savedTenant.name,
      plan: savedTenant.plan,
      status: savedTenant.status,
      ownerId: command.ownerId || '',
      createdAt: savedTenant.createdAt,
    };
  }

  // Event handler for BusinessCreatedEvent
  // In a real app, register this with the CQRS event bus
  async handle(event: BusinessCreatedEvent): Promise<void> {
    // Could trigger: send welcome email, setup default resources, etc.
    console.log(`[Event] BusinessCreated: ${event.slug} (${event.tenantId})`);
  }
}
