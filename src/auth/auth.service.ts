import { Injectable, UnauthorizedException, ConflictException, BadRequestException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { RegisterDto } from './dto/auth.dto';
import { BusinessRole } from '../core/roles/roles.enum';

@Injectable()
export class AuthService {
  private users: Map<string, any> =
    (global as any).__authUsers || ((global as any).__authUsers = new Map<string, any>());
  private refreshTokenStore = new Map<string, any>();
  private passwordResetOtp = new Map<string, any>();
  private emailVerificationOtp = new Map<string, any>();

  constructor(
    private jwtService: JwtService,
    private configService: ConfigService,
  ) {}

  async register(dto: RegisterDto) {
    const existing = Array.from(this.users.values()).find(u => u.email === dto.email);
    if (existing) {
      throw new ConflictException('Email already registered');
    }

    const userId = uuidv4();
    const passwordHash = await bcrypt.hash(dto.password, 12);
    const isPlatformAdmin = dto.role === BusinessRole.PLATFORM_ADMIN;
    const tenantId = isPlatformAdmin ? undefined : uuidv4();

    const user: any = {
      id: userId,
      email: dto.email,
      firstName: dto.firstName,
      lastName: dto.lastName,
      passwordHash,
      roles: [dto.role || BusinessRole.BUSINESS_OWNER],
      permissions: [],
      emailVerified: this.configService.get('NODE_ENV') !== 'production',
      mfaEnabled: false,
      mfaSecret: null,
      mfaRecoveryCodes: null,
      suspended: false,
      avatarUrl: null,
      phone: null,
      metadata: null,
      tenantId: tenantId || undefined,
      tenant: tenantId ? { id: tenantId, slug: dto.tenantSlug || `tenant-${Date.now()}`, name: dto.businessName || 'My Business' } : undefined,
      refreshTokens: [],
      createdAt: new Date(),
      updatedAt: new Date(),
      lastLoginAt: null,
      lastLoginIp: null,
      lastLoginDevice: null,
    };

    user.permissions = this.buildPermissions(user.roles);
    this.users.set(userId, user);

    return { userId, email: user.email };
  }

  async validateUser(email: string, password: string) {
    const user = Array.from(this.users.values()).find(u => u.email === email);
    if (!user) return null;

    const isValid = await bcrypt.compare(password, user.passwordHash);
    if (!isValid) return null;

    user.lastLoginAt = new Date();
    return {
      userId: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      roles: user.roles,
      permissions: user.permissions,
      tenantId: user.tenantId,
      tenantSlug: user.tenant?.slug,
      businessName: user.tenant?.name,
      mfaEnabled: user.mfaEnabled,
    };
  }

  async generateTokens(user: any, deviceInfo?: { ipAddress?: string; userAgent?: string }) {
    const accessPayload = {
      sub: user.userId,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      roles: user.roles,
      permissions: user.permissions,
      tenantId: user.tenantId,
      tenantSlug: user.tenantSlug,
      businessName: user.businessName,
      mfaEnabled: user.mfaEnabled,
    };

    const accessToken = this.jwtService.sign(accessPayload, { expiresIn: '15m' });
    const refreshToken = uuidv4();

    this.refreshTokenStore.set(refreshToken, {
      userId: user.userId,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      deviceInfo,
    });

    return { accessToken, refreshToken, expiresIn: 900 };
  }

  async refreshTokens(refreshToken: string) {
    const record = this.refreshTokenStore.get(refreshToken);
    if (!record || record.expiresAt < new Date()) {
      this.refreshTokenStore.delete(refreshToken);
      return null;
    }

    const user = this.users.get(record.userId);
    if (!user) return null;

    return this.generateTokens({
      userId: user.id, email: user.email,
      firstName: user.firstName, lastName: user.lastName,
      roles: user.roles, permissions: user.permissions,
      tenantId: user.tenantId, tenantSlug: user.tenant?.slug,
      businessName: user.tenant?.name, mfaEnabled: user.mfaEnabled,
    });
  }

  async revokeRefreshToken(refreshToken: string) {
    return this.refreshTokenStore.delete(refreshToken);
  }

  async requestPasswordReset(email: string) {
    const user = Array.from(this.users.values()).find(u => u.email === email);
    if (!user) {
      return { message: 'If the email exists, a reset code has been sent.' };
    }

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    this.passwordResetOtp.set(email, { otp, expiresAt: new Date(Date.now() + 10 * 60 * 1000) });
    console.log(`[Password Reset] OTP for ${email}: ${otp}`);
    return { message: 'If the email exists, a reset code has been sent.' };
  }

  async resetPassword(otp: string, newPassword: string) {
    let email: string | undefined;
    for (const [key, value] of this.passwordResetOtp.entries()) {
      if (value.otp === otp && value.expiresAt > new Date()) {
        email = key;
        this.passwordResetOtp.delete(key);
        break;
      }
    }
    if (!email) return false;

    const user = Array.from(this.users.values()).find(u => u.email === email);
    if (!user) return false;

    user.passwordHash = await bcrypt.hash(newPassword, 12);
    this.users.set(user.id, user);
    return true;
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = this.users.get(userId);
    if (!user) return false;

    const isValid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isValid) return false;

    user.passwordHash = await bcrypt.hash(newPassword, 12);
    this.users.set(userId, user);
    return true;
  }

  async enableMfa(userId: string, code: string) {
    if (code.length !== 6 || !/^\d+$/.test(code)) return null;

    const user = this.users.get(userId);
    if (!user) return null;

    const mfaSecret = uuidv4().replace(/-/g, '').substring(0, 16).toUpperCase();
    user.mfaEnabled = true;
    user.mfaSecret = mfaSecret;
    this.users.set(userId, user);

    return {
      secret: mfaSecret,
      qrCodeUri: `otpauth://totp/Kontorol:${user.email}?secret=${mfaSecret}&digits=6&period=30`,
      recoveryCodes: Array.from({ length: 8 }, () => Math.random().toString(36).substring(2, 10).toUpperCase()),
    };
  }

  async disableMfa(userId: string, password: string) {
    const user = this.users.get(userId);
    if (!user) return false;

    const isValid = await bcrypt.compare(password, user.passwordHash);
    if (!isValid) return false;

    user.mfaEnabled = false;
    user.mfaSecret = null;
    user.mfaRecoveryCodes = null;
    this.users.set(userId, user);
    return true;
  }

  async verifyEmail(otp: string) {
    let email: string | undefined;
    for (const [key, value] of this.emailVerificationOtp.entries()) {
      if (value.otp === otp && value.expiresAt > new Date()) {
        email = key;
        this.emailVerificationOtp.delete(key);
        break;
      }
    }
    if (!email) return false;

    const user = Array.from(this.users.values()).find(u => u.email === email);
    if (!user) return false;

    user.emailVerified = true;
    this.users.set(user.id, user);
    return true;
  }

  async resendVerification(email: string) {
    const user = Array.from(this.users.values()).find(u => u.email === email);
    if (!user || user.emailVerified) return false;

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    this.emailVerificationOtp.set(email, { otp, expiresAt: new Date(Date.now() + 10 * 60 * 1000) });
    console.log(`[Email Verification] OTP for ${email}: ${otp}`);
    return true;
  }

  async getUserById(userId: string) {
    return this.users.get(userId) || null;
  }

  private buildPermissions(roles: BusinessRole[]) {
    const permissionMap: Record<BusinessRole, string[]> = {
      [BusinessRole.BUSINESS_OWNER]: ['*'],
      [BusinessRole.BRANCH_MANAGER]: ['dashboard.view', 'products.view', 'inventory.*', 'pos.*', 'orders.*', 'customers.view', 'reports.view'],
      [BusinessRole.CASHIER]: ['dashboard.view', 'pos.sales', 'pos.receipts', 'orders.create'],
      [BusinessRole.INVENTORY_OFFICER]: ['dashboard.view', 'products.*', 'inventory.*'],
      [BusinessRole.ACCOUNTANT]: ['dashboard.view', 'expenses.*', 'income.*', 'journal.*', 'reports.*'],
      [BusinessRole.PROCUREMENT_OFFICER]: ['dashboard.view', 'products.view', 'inventory.*', 'suppliers.*', 'purchases.*'],
      [BusinessRole.SALES_REPRESENTATIVE]: ['dashboard.view', 'customers.*', 'orders.*', 'products.view'],
      [BusinessRole.AUDITOR]: ['dashboard.view', 'products.view', 'inventory.view', 'orders.view', 'customers.view', 'reports.view', 'audit.logs.view'],
      [BusinessRole.PLATFORM_ADMIN]: ['*'],
      [BusinessRole.SUPPORT_AGENT]: ['support.*', 'tenant.view', 'audit.logs.view'],
      [BusinessRole.BILLING_ADMIN]: ['tenant.subscription', 'tenant.billing', 'reports.view'],
    };

    const permissions = new Set<string>();
    for (const role of roles) {
      const perms = permissionMap[role] || [];
      for (const p of perms) {
        if (p === '*') { permissions.add('*'); break; }
        permissions.add(p);
      }
    }
    return Array.from(permissions);
  }
}
