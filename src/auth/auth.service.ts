import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  BadRequestException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { Repository, LessThan } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { RegisterDto, UpdateProfileDto } from './dto/auth.dto';
import { BusinessRole } from '../core/roles/roles.enum';
import { User, VerificationCode } from './entities/user.entity';
import { Tenant } from '../tenant/entities/tenant.entity';
import { TokensService } from './tokens.service';
import { EmailService } from '../integrations/email/email.service';
import { buildOtpEmail } from '../integrations/email/email-template';
import { PermissionService } from '../core/permissions/permission.service';
import { generateTotpSecret, verifyTotp, buildOtpAuthUri } from './totp';

const OTP_TTL_MINUTES = 10;
const OTP_LENGTH = 6;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(User)
    private userRepo: Repository<User>,
    @InjectRepository(VerificationCode)
    private verificationRepo: Repository<VerificationCode>,
    @InjectRepository(Tenant)
    private tenantRepo: Repository<Tenant>,
    private tokensService: TokensService,
    private emailService: EmailService,
    private configService: ConfigService,
    private permissionService: PermissionService,
  ) {}

  // ─── Registration ─────────────────────────────────────────────────────

  async register(dto: RegisterDto) {
    const email = dto.email.toLowerCase().trim();
    const existing = await this.userRepo.findOne({ where: { email } });
    if (existing) {
      throw new ConflictException('Email already registered');
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const roles = [dto.role || BusinessRole.BUSINESS_OWNER];
    const isPlatformRole =
      roles[0] === BusinessRole.PLATFORM_ADMIN ||
      roles[0] === BusinessRole.SUPPORT_AGENT ||
      roles[0] === BusinessRole.BILLING_ADMIN;

    const userId = uuidv4();

    const user = await this.userRepo.manager.transaction(async (manager) => {
      const users = manager.getRepository(User);
      const tenants = manager.getRepository(Tenant);
      const duplicate = await users.findOne({ where: { email } });
      if (duplicate) {
        throw new ConflictException('Email already registered');
      }

      const tenant = isPlatformRole
        ? null
        : await this.createTenantForOwner(
            dto.businessName || `${dto.firstName} ${dto.lastName}`,
            dto.tenantSlug,
            email,
            dto.plan,
            tenants,
          );

      const user = users.create({
        id: userId,
        email,
        firstName: dto.firstName,
        lastName: dto.lastName,
        passwordHash,
        roles,
        permissions: this.permissionService.getAllPermissionsForRoles(roles),
        // Always require email verification via OTP.
        emailVerified: false,
        mfaEnabled: false,
        suspended: false,
        tenantId: tenant?.id,
      });

      await users.save(user);

      if (tenant) {
        await tenants.update(tenant.id, { ownerId: user.id });
      }

      return user;
    });

    const tenantId = user.tenantId;

    if (!user.emailVerified) {
      await this.issueOtp(email, 'email_verification');
    }

    return { userId: user.id, email: user.email, tenantId };
  }

  private async createTenantForOwner(
    name: string,
    requestedSlug: string | undefined,
    email: string,
    plan?: string,
    tenantRepo: Repository<Tenant> = this.tenantRepo,
  ): Promise<Tenant> {
    const baseSlug = (requestedSlug || name)
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 50) || 'business';

    let slug = baseSlug;
    let attempt = 0;
    while (await tenantRepo.findOne({ where: { slug } })) {
      attempt += 1;
      slug = `${baseSlug}-${attempt + 1}`;
    }

    const tenant = tenantRepo.create({
      id: uuidv4(),
      slug,
      name: name.slice(0, 255),
      email,
      plan: plan || 'Starter',
      status: 'Trial',
      active: true,
      trial: true,
      trialEndsAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
      ownerId: null,
      currency: 'NGN',
    });

    return tenantRepo.save(tenant);
  }

  // ─── Login ────────────────────────────────────────────────────────────

  async validateUser(email: string, password: string) {
    const user = await this.userRepo
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .leftJoinAndSelect('user.tenant', 'tenant')
      .where('LOWER(user.email) = LOWER(:email)', { email })
      .getOne();

    if (!user) return null;
    if (!user.passwordHash) return null;

    const isValid = await bcrypt.compare(password, user.passwordHash);
    if (!isValid) return null;
    if (user.suspended) {
      throw new UnauthorizedException('Account suspended');
    }

    return {
      userId: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      roles: user.roles,
      permissions: user.permissions || [],
      tenantId: user.tenantId,
      tenantSlug: user.tenant?.slug,
      businessName: user.tenant?.name,
      mfaEnabled: user.mfaEnabled,
    };
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    const user = await this.userRepo.findOne({ where: { id: userId }, relations: ['tenant'] })
    if (!user) throw new Error('User not found')
    if (dto.firstName) user.firstName = dto.firstName
    if (dto.lastName) user.lastName = dto.lastName
    await this.userRepo.save(user)
    if (dto.businessName && user.tenant) {
      user.tenant.name = dto.businessName
      await this.tenantRepo.save(user.tenant)
    }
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
    }
  }

  /**
   * Record a successful login and issue an access/refresh token pair.
   */
  async generateTokens(
    identity: { userId: string },
    deviceInfo?: { ipAddress?: string; userAgent?: string },
  ) {
    const user = await this.userRepo.findOne({
      where: { id: identity.userId },
      relations: ['tenant'],
    });

    if (!user) {
      throw new UnauthorizedException('User no longer exists');
    }
    if (user.suspended) {
      throw new UnauthorizedException('Account suspended');
    }

    user.lastLoginAt = new Date();
    user.lastLoginIp = deviceInfo?.ipAddress;
    user.lastLoginDevice = deviceInfo?.userAgent;
    await this.userRepo.update(user.id, {
      lastLoginAt: user.lastLoginAt,
      lastLoginIp: user.lastLoginIp,
      lastLoginDevice: user.lastLoginDevice,
    });

    return this.tokensService.generateTokens(user, deviceInfo);
  }

  /** Verify a TOTP code for a user who has MFA enabled. */
  async verifyLoginMfa(userId: string, code: string): Promise<boolean> {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user || !user.mfaEnabled || !user.mfaSecret) return false;

    if (verifyTotp(user.mfaSecret, code)) return true;

    const recoveryCodes = user.mfaRecoveryCodes || [];
    if (recoveryCodes.includes(code)) {
      await this.userRepo.update(user.id, {
        mfaRecoveryCodes: recoveryCodes.filter((c) => c !== code),
      });
      return true;
    }

    return false;
  }

  async verifyLoginOtp(email: string, otp: string) {
    const code = await this.consumeOtp(otp, 'login');
    if (!code || code.email.toLowerCase() !== email.toLowerCase().trim()) return null;

    const user = await this.userRepo
      .createQueryBuilder('user')
      .leftJoinAndSelect('user.tenant', 'tenant')
      .where('LOWER(user.email) = LOWER(:email)', { email: code.email })
      .getOne();

    if (!user || user.suspended) return null;

    return {
      userId: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      roles: user.roles,
      permissions: user.permissions || [],
      tenantId: user.tenantId,
      tenantSlug: user.tenant?.slug,
      businessName: user.tenant?.name,
      mfaEnabled: user.mfaEnabled,
    };
  }

  async issueLoginOtp(email: string) {
    const user = await this.userRepo.findOne({ where: { email: email.toLowerCase().trim() } });
    if (!user) return;
    await this.issueOtp(user.email, 'login');
  }

  async refreshTokens(refreshToken: string) {
    await this.tokensService.pruneExpired();
    return this.tokensService.rotateRefreshToken(refreshToken);
  }

  async revokeRefreshToken(refreshToken: string) {
    return this.tokensService.revokeRefreshToken(refreshToken);
  }

  async invalidateAllSessions(userId: string) {
    return this.tokensService.revokeUserTokens(userId);
  }

  // ─── Password reset ───────────────────────────────────────────────────

  async requestPasswordReset(email: string) {
    const message = 'If the email exists, a reset code has been sent.';
    const user = await this.userRepo.findOne({ where: { email: email.toLowerCase().trim() } });
    if (!user) return { message };

    await this.issueOtp(user.email, 'password_reset');
    return { message };
  }

  async resetPassword(otp: string, newPassword: string) {
    const code = await this.consumeOtp(otp, 'password_reset');
    if (!code) return false;

    const user = await this.userRepo.findOne({ where: { email: code.email } });
    if (!user) return false;

    user.passwordHash = await bcrypt.hash(newPassword, 12);
    await this.userRepo.update(user.id, { passwordHash: user.passwordHash });

    // A password reset invalidates every existing session.
    await this.tokensService.revokeUserTokens(user.id);
    return true;
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await this.userRepo
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.id = :userId', { userId })
      .getOne();

    if (!user) return false;

    const isValid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isValid) return false;

    await this.userRepo.update(userId, { passwordHash: await bcrypt.hash(newPassword, 12) });
    await this.tokensService.revokeUserTokens(userId);
    return true;
  }

  // ─── MFA ──────────────────────────────────────────────────────────────

  /**
   * Two-step enrollment: the first call issues a secret + recovery codes and
   * returns `requiresVerification`. The second call (same DTO, with a code from
   * the authenticator app) confirms the secret and turns MFA on.
   */
  async enableMfa(userId: string, code = '') {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) return null;
    if (user.mfaEnabled) {
      throw new ConflictException('MFA is already enabled');
    }
    if (user.suspended) {
      throw new UnauthorizedException('Account suspended');
    }

    // Confirmation step
    if (user.mfaSecret) {
      if (!verifyTotp(user.mfaSecret, code)) return null;

      const recoveryCodes = user.mfaRecoveryCodes || [];
      await this.userRepo.update(user.id, { mfaEnabled: true, mfaRecoveryCodes: recoveryCodes });
      return { enabled: true, secret: user.mfaSecret, recoveryCodes };
    }

    // Enrollment step
    const secret = generateTotpSecret();
    const recoveryCodes = Array.from({ length: 8 }, () =>
      uuidv4().replace(/-/g, '').slice(0, 10).toUpperCase(),
    );

    await this.userRepo.update(user.id, {
      mfaSecret: secret,
      mfaRecoveryCodes: recoveryCodes,
      mfaEnabled: false,
    });

    return {
      enabled: false,
      requiresVerification: true,
      secret,
      qrCodeUri: buildOtpAuthUri(secret, user.email),
      recoveryCodes,
    };
  }

  async disableMfa(userId: string, password: string) {
    const user = await this.userRepo
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.id = :userId', { userId })
      .getOne();

    if (!user) return false;

    const isValid = await bcrypt.compare(password, user.passwordHash);
    if (!isValid) return false;

    await this.userRepo.update(userId, {
      mfaEnabled: false,
      mfaSecret: null,
      mfaRecoveryCodes: null,
    });
    return true;
  }

  // ─── Email verification ───────────────────────────────────────────────

  async verifyEmail(otp: string) {
    const code = await this.consumeOtp(otp, 'email_verification');
    if (!code) return false;

    const user = await this.userRepo.findOne({ where: { email: code.email } });
    if (!user) return false;

    await this.userRepo.update(user.id, { emailVerified: true });
    return code.email;
  }

  async resendVerification(email: string) {
    const user = await this.userRepo.findOne({ where: { email: email.toLowerCase().trim() } });
    if (!user || user.emailVerified) return false;

    await this.issueOtp(user.email, 'email_verification');
    return true;
  }

  // ─── Profile ──────────────────────────────────────────────────────────

  async getUserById(userId: string) {
    const user = await this.userRepo.findOne({
      where: { id: userId },
      relations: ['tenant'],
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  // ─── Helpers ──────────────────────────────────────────────────────────

  private async issueOtp(email: string, purpose: 'password_reset' | 'email_verification' | 'login') {
    // Only one live code per email/purpose.
    await this.verificationRepo.delete({ email, purpose });

    const code = Math.floor(10 ** (OTP_LENGTH - 1) + Math.random() * 9 * 10 ** (OTP_LENGTH - 1))
      .toString()
      .slice(0, OTP_LENGTH);

    await this.verificationRepo.save(
      this.verificationRepo.create({
        id: uuidv4(),
        email,
        purpose,
        code,
        expiresAt: new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000),
      }),
    );

    const { subject, html, text } = buildOtpEmail(code, purpose, OTP_TTL_MINUTES);

    try {
      await this.emailService.send({ to: email, subject, html, text });
    } catch (error) {
      // Do not leak delivery failures to the caller; surface them in logs only.
      this.logger.warn(
        `Failed to send ${purpose} email to ${email}: ${(error as Error).message}`,
      );
    }

    if (this.configService.get('NODE_ENV') !== 'production') {
      this.logger.log(`[DEV] OTP for ${email} (${purpose}): ${code}`);
    }
    return code;
  }

  private async consumeOtp(
    otp: string,
    purpose: 'password_reset' | 'email_verification' | 'login',
  ): Promise<VerificationCode | null> {
    const record = await this.verificationRepo.findOne({
      where: { code: otp, purpose, consumedAt: null as any },
      order: { createdAt: 'DESC' },
    });

    if (!record) return null;
    if (record.expiresAt < new Date()) return null;

    record.consumedAt = new Date();
    await this.verificationRepo.save(record);
    return record;
  }

  /** Remove codes that expired long ago. */
  async pruneVerificationCodes(): Promise<void> {
    await this.verificationRepo.delete({
      expiresAt: LessThan(new Date(Date.now() - 24 * 60 * 60 * 1000)),
    });
  }
}
