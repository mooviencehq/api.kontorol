import {
  IsEmail,
  IsString,
  MinLength,
  MaxLength,
  Matches,
  IsOptional,
  IsBoolean,
  IsEnum,
  IsNumber,
  IsArray,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BusinessRole } from '../../core/roles/roles.enum';

// ─── Register ──────────────────────────────────────────────────────────

export class RegisterDto {
  @ApiProperty({ example: 'newuser@example.com', description: 'User email address' })
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'SecurePassword123!', minLength: 8, description: 'Password (min 8 chars, 1 upper, 1 lower, 1 number)' })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/, {
    message: 'Password must contain at least 1 uppercase, 1 lowercase, and 1 number',
  })
  password: string;

  @ApiProperty({ example: 'John Doe', description: 'Full name' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  firstName: string;

  @ApiProperty({ example: 'Doe', description: 'Last name' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  lastName: string;

  @ApiProperty({ example: 'FreshMart Stores', description: 'Business name (for new tenant owner)' })
  @IsString()
  @IsOptional()
  businessName?: string;

  @ApiProperty({ example: 'freshmart', description: 'Tenant slug (optional, generated if not provided)' })
  @IsString()
  @IsOptional()
  tenantSlug?: string;

  @ApiProperty({ enum: BusinessRole, description: 'Initial business role', required: false })
  @IsEnum(BusinessRole)
  @IsOptional()
  role?: BusinessRole;

  @ApiProperty({ enum: ['Starter', 'Essentials', 'Growth', 'Enterprise'], description: 'Subscription plan', required: false })
  @IsOptional()
  plan?: 'Starter' | 'Essentials' | 'Growth' | 'Enterprise';
}

// ─── Login ──────────────────────────────────────────────────────────────

export class LoginDto {
  @ApiProperty({ example: 'user@example.com' })
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'SecurePassword123!' })
  @IsString()
  password: string;
}

// ─── Refresh Token ──────────────────────────────────────────────────────

export class RefreshTokenDto {
  @ApiProperty({ description: 'The refresh token returned during login' })
  @IsString()
  refreshToken: string;
}

// ─── Forgot Password ────────────────────────────────────────────────────

export class ForgotPasswordDto {
  @ApiProperty({ example: 'user@example.com' })
  @IsEmail()
  email: string;
}

// ─── Reset Password ──────────────────────────────────────────────────────

export class ResetPasswordDto {
  @ApiProperty({ description: 'OTP code sent to email' })
  @IsString()
  @MinLength(6)
  @MaxLength(6)
  otp: string;

  @ApiProperty({ example: 'newSecurePassword123!', minLength: 8 })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/)
  newPassword: string;
}

// ─── Change Password (authenticated user) ──────────────────────────────

export class ChangePasswordDto {
  @ApiProperty({ example: 'currentPassword123!' })
  @IsString()
  currentPassword: string;

  @ApiProperty({ example: 'newSecurePassword123!' })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/)
  newPassword: string;
}

// ─── Enable MFA ─────────────────────────────────────────────────────────

export class EnableMfaDto {
  @ApiPropertyOptional({
    description:
      'TOTP verification code from the authenticator app. Omit on the first call to receive the secret.',
  })
  @IsString()
  @IsOptional()
  @MinLength(6)
  @MaxLength(6)
  code?: string;
}

// ─── Login with MFA ─────────────────────────────────────────────────────

export class LoginMfaDto extends LoginDto {
  @ApiPropertyOptional({ description: 'TOTP code, required when MFA is enabled' })
  @IsString()
  @IsOptional()
  mfaCode?: string;
}

// ─── Verify login OTP ───────────────────────────────────────────────────

export class VerifyLoginOtpDto {
  @ApiProperty({ example: 'user@example.com' })
  @IsEmail()
  email: string;

  @ApiProperty({ description: 'Six-digit code sent to the user email' })
  @IsString()
  @MinLength(6)
  @MaxLength(6)
  otp: string;
}

// ─── Verify MFA challenge ───────────────────────────────────────────────

export class VerifyMfaDto {
  @ApiProperty({ description: 'Short-lived token returned after the OTP step' })
  @IsString()
  mfaToken: string;

  @ApiProperty({ description: 'TOTP code from the authenticator app, or a recovery code' })
  @IsString()
  @MinLength(6)
  @MaxLength(12)
  code: string;
}

// ─── Verify Email ───────────────────────────────────────────────────────

export class VerifyEmailDto {
  @ApiProperty({ description: 'OTP code sent to email' })
  @IsString()
  @MinLength(6)
  @MaxLength(6)
  otp: string;
}

// ─── Invite User ────────────────────────────────────────────────────────

export class InviteUserDto {
  @ApiProperty({ example: 'employee@example.com' })
  @IsEmail()
  email: string;

  @ApiProperty({ enum: BusinessRole })
  @IsEnum(BusinessRole)
  role: BusinessRole;

  @ApiProperty({ example: 'Ikeja Main', description: 'Assigned outlet name' })
  @IsString()
  @IsOptional()
  outlet?: string;

  @ApiProperty({ example: 'All outlets', description: 'Outlet access level' })
  @IsString()
  @IsOptional()
  outletAccess?: 'single' | 'all';

  @ApiProperty({ description: 'Custom role permissions (if custom role allowed)' })
  @IsArray()
  @IsOptional()
  permissions?: string[];
}

// ─── Disable MFA ────────────────────────────────────────────────────────

export class DisableMfaDto {
  @ApiProperty({ example: 'currentPassword123!', description: 'Current account password' })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password: string;
}

// ─── Profile update ─────────────────────────────────────────────────────

export class UpdateProfileDto {
  @ApiPropertyOptional({ example: 'John', description: 'First name' })
  @IsString()
  @IsOptional()
  @MinLength(1)
  @MaxLength(100)
  firstName?: string;

  @ApiPropertyOptional({ example: 'Doe', description: 'Last name' })
  @IsString()
  @IsOptional()
  @MinLength(1)
  @MaxLength(100)
  lastName?: string;

  @ApiPropertyOptional({ example: 'FreshMart Stores', description: 'Business name' })
  @IsString()
  @IsOptional()
  @MinLength(1)
  @MaxLength(255)
  businessName?: string;
}
