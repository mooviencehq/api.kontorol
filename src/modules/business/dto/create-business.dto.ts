import { IsString, IsOptional, IsEnum, IsBoolean, IsNumber, IsArray, MinLength, MaxLength, Matches, IsEmail, Min, Max } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BusinessRole } from '../../../core/roles/roles.enum';

export class CreateBusinessDto {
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

  @ApiProperty({ example: 'owner@freshmart.com', description: 'Contact email', required: false })
  @IsString()
  @IsOptional()
  email?: string;

  @ApiProperty({ example: '+234 803 555 0142', description: 'Contact phone', required: false })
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
  plan: string;

  @ApiProperty({ enum: ['Active', 'Trial', 'Suspended', 'Pending verification'], example: 'Active', required: false })
  @IsEnum(['Active', 'Trial', 'Suspended', 'Pending verification'])
  @IsOptional()
  status?: string;

  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000', description: 'Owner user ID', required: false })
  @IsString()
  @IsOptional()
  ownerId?: string;

  @ApiProperty({ example: 3, description: 'Number of branches', required: false, default: 0 })
  @IsNumber()
  @IsOptional()
  branchCount?: number;
}

export class UpdateBusinessDto {
  @ApiProperty({ description: 'Display name', required: false })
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
  plan?: string;

  @ApiProperty({ enum: ['Active', 'Trial', 'Suspended', 'Pending verification'], required: false })
  @IsEnum(['Active', 'Trial', 'Suspended', 'Pending verification'])
  @IsOptional()
  status?: string;

  @ApiProperty({ description: 'Branding config', required: false })
  @IsOptional()
  branding?: Record<string, any>;

  @ApiProperty({ description: 'Tax settings', required: false })
  @IsOptional()
  taxSettings?: Record<string, any>;

  @ApiProperty({ description: 'Receipt settings', required: false })
  @IsOptional()
  receiptSettings?: Record<string, any>;

  @ApiProperty({ description: 'POS settings', required: false })
  @IsOptional()
  posSettings?: Record<string, any>;
}

export class CompleteBusinessOnboardingDto {
  @ApiProperty({ example: 'FreshMart Stores' })
  @IsString()
  @MinLength(2)
  @MaxLength(255)
  businessName: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  @MaxLength(255)
  legalName?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({ example: 'Retail' })
  @IsString()
  @IsOptional()
  industry?: string;

  @ApiPropertyOptional()
  @IsEmail()
  @IsOptional()
  email?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  phone?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  address?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  city?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  state?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  country?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  postalCode?: string;

  @ApiPropertyOptional({ example: 'Africa/Lagos' })
  @IsString()
  @IsOptional()
  timezone?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  logoUrl?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  coverImageUrl?: string;

  @ApiPropertyOptional({ example: '#6642c2' })
  @IsString()
  @IsOptional()
  @Matches(/^#[0-9a-fA-F]{6}$/)
  primaryColor?: string;

  @ApiPropertyOptional({ example: 'NGN' })
  @IsString()
  @IsOptional()
  @MaxLength(3)
  currency?: string;

  @ApiPropertyOptional({ example: 7.5 })
  @IsNumber()
  @Min(0)
  @Max(100)
  @IsOptional()
  taxRate?: number;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  taxId?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  receiptFooter?: string;

  @ApiPropertyOptional({ example: 'Main outlet' })
  @IsString()
  @IsOptional()
  outletName?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  outletCode?: string;
}

export class CreateBusinessSettingsDto {
  @ApiProperty({ enum: ['business_profile', 'outlets', 'tax', 'receipt', 'pos'], example: 'business_profile' })
  @IsEnum(['business_profile', 'outlets', 'tax', 'receipt', 'pos'])
  category: string;

  @ApiProperty({ example: 'Business Name', description: 'Setting name' })
  @IsString()
  @MinLength(1)
  setting: string;

  @ApiProperty({ example: 'FreshMart Stores', description: 'Setting value' })
  @IsString()
  value: string;

  @ApiProperty({ description: 'Setting description', required: false })
  @IsString()
  @IsOptional()
  description?: string;
}

export class InviteEmployeeDto {
  @ApiProperty({ example: 'employee@example.com' })
  @IsString()
  @Matches(/^[\w.-]+@[\w.-]+\.\w+$/)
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

export class UpdateEmployeeDto {
  @ApiProperty({ example: 'Jane Doe', description: 'Full name', required: false })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiProperty({ example: 'jane.doe@example.com', description: 'Email', required: false })
  @IsString()
  @IsOptional()
  email?: string;

  @ApiProperty({ enum: BusinessRole, required: false })
  @IsEnum(BusinessRole)
  @IsOptional()
  role?: BusinessRole;

  @ApiProperty({ example: 'Ikeja Main', description: 'Assigned outlet', required: false })
  @IsString()
  @IsOptional()
  outlet?: string;

  @ApiProperty({ enum: ['single', 'all'], required: false })
  @IsEnum(['single', 'all'])
  @IsOptional()
  outletAccess?: 'single' | 'all';

  @ApiProperty({ enum: ['Active', 'Invite pending', 'Suspended'], required: false })
  @IsEnum(['Active', 'Invite pending', 'Suspended'])
  @IsOptional()
  status?: string;

  @ApiProperty({ description: 'Custom permissions', required: false })
  @IsOptional()
  permissions?: string[];
}
