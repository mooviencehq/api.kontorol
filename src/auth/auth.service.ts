import { getPlanDefinition } from '../core/plans/plans';
import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Repository, LessThan } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { RegisterDto, UpdateProfileDto } from './dto/auth.dto';
import { BusinessRole } from '../core/roles/roles.enum';
import { User, VerificationCode } from './entities/user.entity';
import { Tenant, Branch } from '../tenant/entities/tenant.entity';
import { BusinessProfile } from '../modules/business/entities/business-profile.entity';
import { TokensService, UserSession } from './tokens.service';
import { EmailService } from '../integrations/email/email.service';
import { buildOtpEmail } from '../integrations/email/email-template';
import { PermissionService } from '../core/permissions/permission.service';
import { generateTotpSecret, verifyTotp, buildOtpAuthUri } from './totp';
import { MFA_CHALLENGE_PURPOSE } from './jwt.config';

const OTP_TTL_MINUTES = 10;
const OTP_LENGTH = 6;

export interface AuthIdentity {
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  roles: BusinessRole[];
  permissions: string[];
  tenantId?: string;
  tenantSlug?: string;
  businessName?: string;
  onboardingCompleted?: boolean;
  /** True once the owner has supplied the business details the workspace needs. */
  businessProfileComplete: boolean;
  branchId?: string;
  emailVerified: boolean;
  mfaEnabled: boolean;
  mustChangePassword: boolean;
}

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
    @InjectRepository(BusinessProfile)
    private profileRepo: Repository<BusinessProfile>,
    private tokensService: TokensService,
    private emailService: EmailService,
    private configService: ConfigService,
    private permissionService: PermissionService,
    private jwtService: JwtService,
  ) {}

  // ─── Registration ─────────────────────────────────────────────────────

  async register(dto: RegisterDto) {
    const email = dto.email.toLowerCase().trim();
    const existing = await this.userRepo.findOne({ where: { email } });
    if (existing) {
      throw new ConflictException('Email already registered');
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);
    // Public sign-up only ever creates a business owner with their own tenant.
    // Platform staff (admin, support, billing) and tenant staff are created by
    // an authenticated admin or owner, never through this endpoint, so the
    // client-supplied role is ignored.
    const roles = [BusinessRole.BUSINESS_OWNER];
    const isPlatformRole = false;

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
        mustChangePassword: false,
        suspended: false,
        tenantId: tenant?.id,
      });

      await users.save(user);

      if (tenant) {
        await tenants.update(tenant.id, { ownerId: user.id });

        // Every business starts with a profile row (so profile-level settings
        // such as tax and receipt preferences have somewhere to live) and a
        // primary outlet (so the outlet switcher and branch scoping work from
        // the first login).
        const profiles = manager.getRepository(BusinessProfile);
        await profiles.save(
          profiles.create({
            tenantId: tenant.id,
            name: tenant.name,
            legalName: tenant.legalName,
            description: '',
            email,
            phone: tenant.phone,
            logoUrl: tenant.logoUrl,
            createdBy: userId,
            updatedBy: userId,
          }),
        );

        const branches = manager.getRepository(Branch);
        await branches.save(
          branches.create({
            tenantId: tenant.id,
            name: 'Main outlet',
            code: 'MAIN',
            isPrimary: true,
            active: true,
            email,
            country: 'Nigeria',
          }),
        );
      }

      return user;
    });

    const tenantId = user.tenantId;

    if (!user.emailVerified) {
      const delivery = await this.issueOtp(email, 'email_verification');
      return { userId: user.id, email: user.email, tenantId, emailSent: delivery.sent, emailDeliveryError: delivery.error };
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
      // A sign-up may trial any self-serve plan for 14 days (then drops to Starter).
      // Enterprise is sales-led and unknown names fall back to Starter.
      plan: (() => {
        const def = getPlanDefinition(plan);
        return def.price === null ? 'Starter' : def.name;
      })(),
      status: 'Trial',
      active: true,
      trial: true,
      trialEndsAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
      ownerId: null,
      currency: 'NGN',
      onboardingCompleted: false,
    });

    return tenantRepo.save(tenant);
  }

  // ─── Login ────────────────────────────────────────────────────────────

  async validateUser(email: string, password: string): Promise<AuthIdentity | null> {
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

    return this.toIdentity(user);
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    const user = await this.userRepo.findOne({ where: { id: userId }, relations: ['tenant'] });
    if (!user) throw new NotFoundException('User not found');
    if (dto.firstName) user.firstName = dto.firstName;
    if (dto.lastName) user.lastName = dto.lastName;
    await this.userRepo.save(user);
    if (dto.businessName && user.tenant) {
      user.tenant.name = dto.businessName;
      await this.tenantRepo.save(user.tenant);
    }
    return this.toIdentity(user);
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

  // ─── MFA ──────────────────────────────────────────────────────────────

  /**
   * Short-lived token proving the password step passed, so the client can
   * complete the second factor without re-sending credentials.
   */
  createMfaChallenge(userId: string): { mfaToken: string; expiresIn: number } {
    const mfaToken = this.jwtService.sign(
      { sub: userId, purpose: MFA_CHALLENGE_PURPOSE },
      { expiresIn: '5m' },
    );
    return { mfaToken, expiresIn: 300 };
  }

  /** Verify a TOTP (or recovery) code against a challenge token. */
  async verifyMfaChallenge(mfaToken: string, code: string): Promise<AuthIdentity | null> {
    let payload: any;
    try {
      payload = this.jwtService.verify(mfaToken);
    } catch {
      return null;
    }

    if (!payload || payload.purpose !== MFA_CHALLENGE_PURPOSE || !payload.sub) {
      return null;
    }

    const valid = await this.verifyLoginMfa(payload.sub, code);
    if (!valid) return null;

    return this.getIdentityById(payload.sub);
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

  async verifyLoginOtp(email: string, otp: string): Promise<AuthIdentity | null> {
    const code = await this.consumeOtp(otp, 'login');
    if (!code || code.email.toLowerCase() !== email.toLowerCase().trim()) return null;

    const user = await this.userRepo
      .createQueryBuilder('user')
      .leftJoinAndSelect('user.tenant', 'tenant')
      .where('LOWER(user.email) = LOWER(:email)', { email: code.email })
      .getOne();

    if (!user || user.suspended) return null;

    // Entering a code that was mailed to this address proves control of the
    // mailbox, so an account that never confirmed its signup email becomes
    // verified here. Without this the guard rejects every request the fresh
    // token is used for, leaving the user stuck in a login loop.
    if (!user.emailVerified) {
      await this.userRepo.update(user.id, { emailVerified: true });
      user.emailVerified = true;
    }

    return this.toIdentity(user);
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

  // ─── Sessions / devices ───────────────────────────────────────────────

  async getSessions(userId: string, currentRefreshToken?: string): Promise<UserSession[]> {
    return this.tokensService.listSessions(userId, currentRefreshToken);
  }

  async revokeSession(userId: string, sessionId: string): Promise<boolean> {
    return this.tokensService.revokeSession(userId, sessionId);
  }

  async revokeAllSessions(userId: string, keepRefreshToken?: string): Promise<number> {
    return this.tokensService.revokeOtherSessions(userId, keepRefreshToken);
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
    await this.userRepo.update(user.id, {
      passwordHash: user.passwordHash,
      mustChangePassword: false,
    });

    // A password reset invalidates every existing session.
    await this.tokensService.revokeUserTokens(user.id);
    return true;
  }

  /**
   * Change the password for a signed-in user. Every other session is revoked;
   * the caller's own session can be kept so the user is not logged out mid-flow.
   */
  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
    keepRefreshToken?: string,
  ) {
    const user = await this.userRepo
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.id = :userId', { userId })
      .getOne();

    if (!user) return false;

    const isValid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isValid) return false;

    await this.userRepo.update(userId, {
      passwordHash: await bcrypt.hash(newPassword, 12),
      mustChangePassword: false,
    });

    await this.tokensService.revokeOtherSessions(userId, keepRefreshToken);
    return true;
  }

  // ─── MFA enrollment ───────────────────────────────────────────────────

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

    return this.issueOtp(user.email, 'email_verification');
  }

  // ─── Profile ──────────────────────────────────────────────────────────

  async getUserById(userId: string): Promise<User> {
    const user = await this.userRepo.findOne({
      where: { id: userId },
      relations: ['tenant'],
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async getIdentityById(userId: string): Promise<AuthIdentity | null> {
    const user = await this.userRepo.findOne({
      where: { id: userId },
      relations: ['tenant'],
    });
    if (!user || user.suspended) return null;
    return this.toIdentity(user);
  }

  // ─── Helpers ──────────────────────────────────────────────────────────

  private async toIdentity(user: User): Promise<AuthIdentity> {
    return {
      userId: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      roles: user.roles,
      permissions: user.permissionOverrides ?? (user.permissions || []),
      tenantId: user.tenantId,
      tenantSlug: user.tenant?.slug,
      businessName: user.tenant?.name,
      onboardingCompleted: user.tenant?.onboardingCompleted ?? true,
      businessProfileComplete: await this.isBusinessProfileComplete(user),
      branchId: user.branchId,
      emailVerified: Boolean(user.emailVerified),
      mfaEnabled: user.mfaEnabled,
      mustChangePassword: Boolean(user.mustChangePassword),
    };
  }

  /**
   * A workspace is only ready once onboarding was submitted and the business
   * has the contact details customers see. This is what sends owners to the
   * business profile before the dashboard after signing in or verifying email.
   */
  private async isBusinessProfileComplete(user: User): Promise<boolean> {
    const tenant = user.tenant;
    if (!tenant) return false;
    if (!tenant.onboardingCompleted) return false;
    if (!tenant.phone?.trim()) return false;
    const profile = await this.profileRepo.findOne({ where: { tenantId: tenant.id } });
    return Boolean(profile?.address?.trim());
  }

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

    let deliveryError: string | undefined;
    try {
      await this.emailService.send({ to: email, subject, html, text });
    } catch (error) {
      deliveryError = (error as Error).message;
      this.logger.warn(`Failed to send ${purpose} email to ${email}: ${deliveryError}`);
    }

    if (this.configService.get('NODE_ENV') !== 'production') {
      this.logger.log(`[DEV] OTP for ${email} (${purpose}): ${code}`);
    }
    return { code, sent: !deliveryError, error: deliveryError };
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
