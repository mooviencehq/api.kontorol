/**
 * Query: GetBusiness
 * Retrieves a business/tenant by ID or slug.
 * Result contains full tenant info with relationships.
 */
export class GetBusinessQuery {
  constructor(
    public readonly id?: string,
    public readonly slug?: string,
    public readonly includeRelations: boolean = false,
  ) {}
}

/**
 * Result of GetBusiness query
 */
export interface GetBusinessResult {
  id: string;
  slug: string;
  name: string;
  legalName?: string;
  description?: string;
  email?: string;
  phone?: string;
  logoUrl?: string;
  coverImageUrl?: string;
  plan: 'Starter' | 'Essentials' | 'Growth' | 'Enterprise';
  active: boolean;
  trial: boolean;
  trialEndsAt?: Date;
  subscriptionEndsAt?: Date;
  branding?: Record<string, any>;
  settings?: Record<string, any>;
  subdomain?: string;
  customDomain?: string;
  currency: string;
  balance: number;
  pendingBalance: number;
  tags?: string[];
  status: string;
  ownerId?: string;
  owner?: {
    id: string;
    name: string;
    email: string;
  };
  branchCount: number;
  userCount: number;
  createdAt: Date;
  updatedAt: Date;
}
