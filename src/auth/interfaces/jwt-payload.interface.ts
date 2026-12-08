export interface JwtPayload {
  sub: string;
  email: string;
  firstName?: string;
  lastName?: string;
  roles: string[];
  permissions: string[];
  tenantId?: string;
  tenantSlug?: string;
  businessName?: string;
  branchId?: string;
  mfaEnabled?: boolean;
  iat?: number;
  exp?: number;
}
