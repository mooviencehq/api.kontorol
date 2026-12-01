import { BusinessRole } from '../../../core/roles/roles.enum';

/**
 * Command: CreateBusiness
 * Creates a new tenant/business on the platform.
 * This command is handled by BusinessCommandHandler.
 */
export class CreateBusinessCommand {
  constructor(
    public readonly slug: string,
    public readonly name: string,
    public readonly legalName?: string,
    public readonly email?: string,
    public readonly phone?: string,
    public readonly logoUrl?: string,
    public readonly coverImageUrl?: string,
    public readonly plan: 'Starter' | 'Essentials' | 'Growth' | 'Enterprise' = 'Starter',
    public readonly status: 'Active' | 'Trial' | 'Suspended' | 'Pending verification' = 'Active',
    public readonly ownerId?: string,
    public readonly branchCount: number = 0,
    public readonly startDate: Date = new Date(),
  ) {}
}

/**
 * Result of creating a business
 */
export interface CreateBusinessResult {
  tenantId: string;
  slug: string;
  name: string;
  plan: string;
  status: string;
  ownerId: string;
  createdAt: Date;
}

/**
 * Event emitted after a business is created
 */
export class BusinessCreatedEvent {
  constructor(
    public readonly tenantId: string,
    public readonly slug: string,
    public readonly name: string,
    public readonly plan: string,
    public readonly ownerId: string,
    public readonly createdAt: Date,
  ) {}
}
