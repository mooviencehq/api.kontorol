import {
  IsString,
  IsOptional,
  IsEnum,
  IsBoolean,
  IsNumber,
  IsArray,
  MinLength,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BusinessRole } from '../../core/roles/roles.enum';

// ─── Create Tenant ─────────────────────────────────────────────────────

export class TenantCreateDto {
  @ApiProperty({ example: 'freshmart', description: 'Unique slug for the tenant subdomain' })
  @IsString()
  @MinLength(3)
  @MaxLength(50)
  slug: string;

  @ApiProperty({ example: 'FreshMart Stores', description: 'Business name' })
  @IsString()
  @MinLength(2)
  @MaxLength(255)
  name: string;

  @ApiProperty({ example: 'FreshMart Enterprises Ltd', description: 'Legal name', required: false })
  @IsString()
  @IsOptional()
  legalName?: string;

  @ApiProperty({ example: 'A leading retail chain in Nigeria', description: 'Business description', required: false })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({ example: 'owner@freshmart.com', description: 'Business contact email', required: false })
  @IsString()
  @IsOptional()
  email?: string;

  @ApiProperty({ example: '+234 803 555 0142', description: 'Business phone', required: false })
  @IsString()
  @IsOptional()
  phone?: string;

  @ApiProperty({ example: 'https://example.com/logo.png', description: 'Logo URL', required: false })
  @IsString()
  @IsOptional()
  logoUrl?: string;

  @ApiProperty({ example: 'https://example.com/cover.jpg', description: 'Cover image URL', required: false })
  @IsString()
  @IsOptional()
  coverImageUrl?: string;

  @ApiProperty({ enum: ['Starter', 'Essentials', 'Growth', 'Enterprise'], example: 'Starter' })
  @IsEnum(['Starter', 'Essentials', 'Growth', 'Enterprise'])
  plan: 'Starter' | 'Essentials' | 'Growth' | 'Enterprise';

  @ApiProperty({ example: true, description: 'Is tenant active', required: false, default: true })
  @IsBoolean()
  @IsOptional()
  active?: boolean;

  @ApiProperty({ example: false, description: 'Is on trial', required: false, default: false })
  @IsBoolean()
  @IsOptional()
  trial?: boolean;

  @ApiProperty({ description: 'Trial end date', required: false })
  @IsOptional()
  trialEndsAt?: Date;

  @ApiProperty({ description: 'Subscription end date', required: false })
  @IsOptional()
  subscriptionEndsAt?: Date;

  @ApiProperty({ description: 'Branding configuration', required: false })
  @IsOptional()
  branding?: Record<string, any>;

  @ApiProperty({ description: 'Tenant settings', required: false })
  @IsOptional()
  settings?: Record<string, any>;

  @ApiProperty({ example: 'freshmart', description: 'Subdomain', required: false })
  @IsString()
  @IsOptional()
  subdomain?: string;

  @ApiProperty({ example: 'store.freshmart.com', description: 'Custom domain', required: false })
  @IsString()
  @IsOptional()
  customDomain?: string;

  @ApiProperty({ example: 'NGN', description: 'Currency code', required: false, default: 'NGN' })
  @IsString()
  @IsOptional()
  currency?: string;

  @ApiProperty({ example: 0, description: 'Current balance', required: false, default: 0 })
  @IsNumber()
  @IsOptional()
  balance?: number;

  @ApiProperty({ example: 0, description: 'Pending balance', required: false, default: 0 })
  @IsNumber()
  @IsOptional()
  pendingBalance?: number;

  @ApiProperty({ description: 'Tags', required: false })
  @IsOptional()
  tags?: string[];

  @ApiProperty({ enum: ['Active', 'Trial', 'Suspended', 'Pending verification'], example: 'Active', required: false })
  @IsEnum(['Active', 'Trial', 'Suspended', 'Pending verification'])
  @IsOptional()
  status?: string;

  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000', description: 'Owner user ID', required: false })
  @IsString()
  @IsOptional()
  ownerId?: string;
}

// ─── Update Tenant ──────────────────────────────────────────────────────

export class TenantUpdateDto {
  @ApiProperty({ example: 'FreshMart Superstores', description: 'Business name', required: false })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiProperty({ description: 'Legal name', required: false })
  @IsString()
  @IsOptional()
  legalName?: string;

  @ApiProperty({ description: 'Description', required: false })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiProperty({ description: 'Email', required: false })
  @IsString()
  @IsOptional()
  email?: string;

  @ApiProperty({ description: 'Phone', required: false })
  @IsString()
  @IsOptional()
  phone?: string;

  @ApiProperty({ description: 'Logo URL', required: false })
  @IsString()
  @IsOptional()
  logoUrl?: string;

  @ApiProperty({ description: 'Cover image URL', required: false })
  @IsString()
  @IsOptional()
  coverImageUrl?: string;

  @ApiProperty({ enum: ['Starter', 'Essentials', 'Growth', 'Enterprise'], required: false })
  @IsEnum(['Starter', 'Essentials', 'Growth', 'Enterprise'])
  @IsOptional()
  plan?: 'Starter' | 'Essentials' | 'Growth' | 'Enterprise';

  @ApiProperty({ description: 'Active status', required: false })
  @IsBoolean()
  @IsOptional()
  active?: boolean;

  @ApiProperty({ description: 'Trial status', required: false })
  @IsBoolean()
  @IsOptional()
  trial?: boolean;

  @ApiProperty({ description: 'Trial end date', required: false })
  @IsOptional()
  trialEndsAt?: Date;

  @ApiProperty({ description: 'Subscription end date', required: false })
  @IsOptional()
  subscriptionEndsAt?: Date;

  @ApiProperty({ description: 'Branding', required: false })
  @IsOptional()
  branding?: Record<string, any>;

  @ApiProperty({ description: 'Settings', required: false })
  @IsOptional()
  settings?: Record<string, any>;

  @ApiProperty({ description: 'Subdomain', required: false })
  @IsString()
  @IsOptional()
  subdomain?: string;

  @ApiProperty({ description: 'Custom domain', required: false })
  @IsString()
  @IsOptional()
  customDomain?: string;

  @ApiProperty({ description: 'Currency', required: false })
  @IsString()
  @IsOptional()
  currency?: string;

  @ApiProperty({ description: 'Balance', required: false })
  @IsNumber()
  @IsOptional()
  balance?: number;

  @ApiProperty({ description: 'Pending balance', required: false })
  @IsNumber()
  @IsOptional()
  pendingBalance?: number;

  @ApiProperty({ description: 'Tags', required: false })
  @IsOptional()
  tags?: string[];

  @ApiProperty({ enum: ['Active', 'Trial', 'Suspended', 'Pending verification'], required: false })
  @IsEnum(['Active', 'Trial', 'Suspended', 'Pending verification'])
  @IsOptional()
  status?: string;

  @ApiProperty({ description: 'Owner ID', required: false })
  @IsString()
  @IsOptional()
  ownerId?: string;
}

// ─── Create Branch ──────────────────────────────────────────────────────

export class BranchCreateDto {
  @ApiProperty({ example: 'Ikeja Main', description: 'Branch name' })
  @IsString()
  @MinLength(2)
  @MaxLength(255)
  name: string;

  @ApiProperty({ example: 'BR-001', description: 'Branch code', required: false })
  @IsString()
  @IsOptional()
  code?: string;

  @ApiProperty({ example: '123 Lagos Road, Ikeja', description: 'Physical address', required: false })
  @IsString()
  @IsOptional()
  address?: string;

  @ApiProperty({ example: 'Lagos', description: 'City', required: false })
  @IsString()
  @IsOptional()
  city?: string;

  @ApiProperty({ example: 'Lagos State', description: 'State', required: false })
  @IsString()
  @IsOptional()
  state?: string;

  @ApiProperty({ example: 'Nigeria', description: 'Country', required: false })
  @IsString()
  @IsOptional()
  country?: string;

  @ApiProperty({ example: '100001', description: 'Postal code', required: false })
  @IsString()
  @IsOptional()
  postalCode?: string;

  @ApiProperty({ example: '+234 803 555 0142', description: 'Phone', required: false })
  @IsString()
  @IsOptional()
  phone?: string;

  @ApiProperty({ example: 'ikeja@freshmart.com', description: 'Email', required: false })
  @IsString()
  @IsOptional()
  email?: string;

  @ApiProperty({ example: true, description: 'Is primary branch', required: false, default: false })
  @IsBoolean()
  @IsOptional()
  isPrimary?: boolean;

  @ApiProperty({ example: false, description: 'Is fulfilment outlet for online orders', required: false, default: false })
  @IsBoolean()
  @IsOptional()
  fulfilmentOutlet?: boolean;
}

// ─── Update Branch ──────────────────────────────────────────────────────

export class BranchUpdateDto {
  @ApiProperty({ description: 'Branch name', required: false })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiProperty({ description: 'Branch code', required: false })
  @IsString()
  @IsOptional()
  code?: string;

  @ApiProperty({ description: 'Address', required: false })
  @IsString()
  @IsOptional()
  address?: string;

  @ApiProperty({ description: 'City', required: false })
  @IsString()
  @IsOptional()
  city?: string;

  @ApiProperty({ description: 'State', required: false })
  @IsString()
  @IsOptional()
  state?: string;

  @ApiProperty({ description: 'Country', required: false })
  @IsString()
  @IsOptional()
  country?: string;

  @ApiProperty({ description: 'Postal code', required: false })
  @IsString()
  @IsOptional()
  postalCode?: string;

  @ApiProperty({ description: 'Phone', required: false })
  @IsString()
  @IsOptional()
  phone?: string;

  @ApiProperty({ description: 'Email', required: false })
  @IsString()
  @IsOptional()
  email?: string;

  @ApiProperty({ description: 'Active status', required: false })
  @IsBoolean()
  @IsOptional()
  active?: boolean;

  @ApiProperty({ description: 'Primary branch', required: false })
  @IsBoolean()
  @IsOptional()
  isPrimary?: boolean;

  @ApiProperty({ description: 'Fulfilment outlet', required: false })
  @IsBoolean()
  @IsOptional()
  fulfilmentOutlet?: boolean;

  @ApiProperty({ description: 'Timezone', required: false })
  @IsString()
  @IsOptional()
  timezone?: string;

  @ApiProperty({ description: 'Metadata', required: false })
  @IsOptional()
  metadata?: Record<string, any>;
}

// ─── Invite User ────────────────────────────────────────────────────────

export class InviteUserDto {
  @ApiProperty({ example: 'employee@example.com' })
  @IsString()
  email: string;

  @ApiProperty({ enum: BusinessRole })
  @IsEnum(BusinessRole)
  role: BusinessRole;

  @ApiProperty({ example: 'Ikeja Main', description: 'Assigned outlet', required: false })
  @IsString()
  @IsOptional()
  outlet?: string;

  @ApiProperty({ enum: ['single', 'all'], example: 'single', description: 'Outlet access level', required: false })
  @IsEnum(['single', 'all'])
  @IsOptional()
  outletAccess?: 'single' | 'all';

  @ApiProperty({ description: 'Custom role permissions', required: false })
  @IsOptional()
  permissions?: string[];
}

// ─── Update User Role ───────────────────────────────────────────────────

export class UpdateUserRoleDto {
  @ApiProperty({ enum: BusinessRole })
  @IsEnum(BusinessRole)
  role: BusinessRole;

  @ApiProperty({ description: 'Assigned outlet', required: false })
  @IsString()
  @IsOptional()
  outlet?: string;

  @ApiProperty({ enum: ['single', 'all'], required: false })
  @IsEnum(['single', 'all'])
  @IsOptional()
  outletAccess?: 'single' | 'all';

  @ApiProperty({ description: 'Custom permissions', required: false })
  @IsOptional()
  permissions?: string[];
}
