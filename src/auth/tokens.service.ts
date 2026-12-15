import { getCachedAccess, setCachedAccess } from '../common/access-cache';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { Repository, Not } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { ConfigService } from '@nestjs/config';
import { JwtPayload } from './interfaces/jwt-payload.interface';
import { User, RefreshToken } from './entities/user.entity';
import { getAccessTokenExpiry, getAccessTokenExpiryOptions, expiryToSeconds } from './jwt.config';
import { UserOutletAssignment } from '../modules/team/user-outlet-assignment.entity';
import { Branch } from '../tenant/entities/tenant.entity';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface UserSession {
  id: string;
  browser: string;
  os: string;
  deviceType: 'desktop' | 'mobile' | 'tablet';
  label: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: Date;
  expiresAt: Date;
  expired: boolean;
  current: boolean;
}

const REFRESH_TOKEN_EXPIRY_DAYS = 7;

/** Minimal user-agent description so the UI can show a readable device name. */
export function describeUserAgent(userAgent?: string | null): {
  browser: string;
  os: string;
  deviceType: 'desktop' | 'mobile' | 'tablet';
  label: string;
} {
  const value = userAgent || '';
  const browser = /Edg\//.test(value)
    ? 'Edge'
    : /OPR\//.test(value)
      ? 'Opera'
      : /Chrome\/\d/.test(value)
        ? 'Chrome'
        : /Firefox\//.test(value)
          ? 'Firefox'
          : /Safari\//.test(value)
            ? 'Safari'
            : 'Unknown browser';
  const os = /Windows NT/.test(value)
    ? 'Windows'
    : /Mac OS X/.test(value)
      ? 'macOS'
      : /Android/.test(value)
        ? 'Android'
        : /(iPhone|iPad|iPod)/.test(value)
          ? 'iOS'
          : /Linux/.test(value)
            ? 'Linux'
            : 'Unknown OS';
  const deviceType: 'desktop' | 'mobile' | 'tablet' = /(iPhone|Android.*Mobile)/.test(value)
    ? 'mobile'
    : /(iPad|Tablet)/.test(value)
      ? 'tablet'
      : 'desktop';

  return { browser, os, deviceType, label: `${browser} on ${os}` };
}

@Injectable()
export class TokensService {
  constructor(
    private jwtService: JwtService,
    @InjectRepository(RefreshToken)
    private refreshTokenRepo: Repository<RefreshToken>,
    @InjectRepository(User)
    private userRepo: Repository<User>,
    @InjectRepository(UserOutletAssignment)
    private outletAssignmentRepo: Repository<UserOutletAssignment>,
    @InjectRepository(Branch)
    private branchRepo: Repository<Branch>,
    private configService: ConfigService,
  ) {}

  private get accessTokenExpiry(): string {
    return getAccessTokenExpiry(this.configService);
  }

  /**
   * Generate an access token and persist a refresh token for the user.
   */
  async generateTokens(
    user: User,
    deviceInfo?: { deviceId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<TokenPair> {
    const accessToken = this.signAccessToken(user);

    const refreshToken = uuidv4();
    const hashedToken = await bcrypt.hash(refreshToken, 10);

    await this.refreshTokenRepo.save(
      this.refreshTokenRepo.create({
        id: uuidv4(),
        userId: user.id,
        token: this.fingerprint(refreshToken),
        hashedToken,
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_EXPIRY_DAYS * 24 * 60 * 60 * 1000),
        deviceId: deviceInfo?.deviceId,
        ipAddress: deviceInfo?.ipAddress,
        userAgent: deviceInfo?.userAgent,
      }),
    );

    return {
      accessToken,
      refreshToken,
      expiresIn: expiryToSeconds(this.accessTokenExpiry),
    };
  }

  signAccessToken(user: User): string {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      roles: user.roles,
      permissions: user.permissionOverrides ?? (user.permissions || []),
      tenantId: user.tenantId,
      tenantSlug: user.tenant?.slug,
      businessName: user.tenant?.name,
      branchId: user.branchId,
      mfaEnabled: user.mfaEnabled,
    };

    return this.jwtService.sign(payload, getAccessTokenExpiryOptions(this.configService));
  }

  /**
   * Exchange a refresh token for a new pair, rotating (and revoking) the old one.
   */
  async rotateRefreshToken(refreshToken: string): Promise<TokenPair | null> {
    const record = await this.refreshTokenRepo.findOne({
      where: { token: this.fingerprint(refreshToken) },
      relations: ['user', 'user.tenant'],
    });

    if (!record) return null;

    const matches = await bcrypt.compare(refreshToken, record.hashedToken);
    if (!matches) return null;

    if (record.expiresAt < new Date()) {
      await this.refreshTokenRepo.delete(record.id);
      return null;
    }
    if (!record.user || record.user.suspended) {
      await this.refreshTokenRepo.delete(record.id);
      return null;
    }

    // Issue the replacement before retiring the old token. If saving the new
    // session fails (e.g. a transient database drop), the caller still holds a
    // valid refresh token and can retry instead of being logged out.
    const pair = await this.generateTokens(record.user, {
      deviceId: record.deviceId,
      ipAddress: record.ipAddress,
      userAgent: record.userAgent,
    });

    // Keep the presented token usable for a short grace window instead of
    // deleting it immediately. Two tabs opened on the same cookie both refresh
    // on load; without this the slower one arrives after the rotation, gets a
    // 401, and its response clears the shared cookie for both tabs. The record
    // is pruned once the window closes.
    await this.refreshTokenRepo.update(record.id, {
      expiresAt: new Date(Date.now() + this.rotationGraceMs),
    });

    return pair;
  }

  /** How long a rotated refresh token may still be reused (default 30s). */
  private get rotationGraceMs(): number {
    const seconds = Number(this.configService.get('REFRESH_REUSE_GRACE_SECONDS', 30));
    return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 30_000;
  }

  async revokeRefreshToken(refreshToken: string): Promise<boolean> {
    const result = await this.refreshTokenRepo.delete({ token: this.fingerprint(refreshToken) });
    return (result.affected || 0) > 0;
  }

  async revokeUserTokens(userId: string): Promise<number> {
    const result = await this.refreshTokenRepo.delete({ userId });
    return result.affected || 0;
  }

  /** Revoke every session except the one identified by keepRawToken. */
  async revokeOtherSessions(userId: string, keepRawToken?: string): Promise<number> {
    if (!keepRawToken) return this.revokeUserTokens(userId);
    const result = await this.refreshTokenRepo.delete({
      userId,
      token: Not(this.fingerprint(keepRawToken)),
    });
    return result.affected || 0;
  }

  /** Active (and recently expired) sessions for a user, newest first. */
  async listSessions(userId: string, currentRawToken?: string): Promise<UserSession[]> {
    const records = await this.refreshTokenRepo.find({
      where: { userId },
      order: { createdAt: 'DESC' },
    });

    const currentFingerprint = currentRawToken ? this.fingerprint(currentRawToken) : null;

    return records.map((record) => {
      const descriptor = describeUserAgent(record.userAgent);
      return {
        id: record.id,
        ...descriptor,
        ipAddress: record.ipAddress || null,
        userAgent: record.userAgent || null,
        createdAt: record.createdAt,
        expiresAt: record.expiresAt,
        expired: record.expiresAt < new Date(),
        current: currentFingerprint !== null && record.token === currentFingerprint,
      };
    });
  }

  async revokeSession(userId: string, sessionId: string): Promise<boolean> {
    const result = await this.refreshTokenRepo.delete({ id: sessionId, userId });
    return (result.affected || 0) > 0;
  }

  /**
   * Load the user behind a JWT, including the tenant needed for scoping.
   */
  /**
   * Per-request user lookup for the JWT strategy, cached briefly. Without the
   * cache every API call made three round-trips to the database before doing
   * any work. Anything that changes a user's access (suspension, roles,
   * outlets, tenant status) calls invalidateUser/invalidateTenant.
   */
  private readonly inflight = new Map<string, Promise<any>>();

  async validateUser(userId: string): Promise<(User & {
    allowedBranchIds: string[] | null;
    outletRestricted: boolean;
    tenantBranchIds: string[];
    primaryBranchId: string | null;
  }) | null> {
    const hit = getCachedAccess(userId);
    if (hit) return hit;
    const pending = this.inflight.get(userId);
    if (pending) return pending;
    const load = this.loadUser(userId)
      .then((value) => {
        if (value) setCachedAccess(userId, value);
        return value;
      })
      .finally(() => this.inflight.delete(userId));
    this.inflight.set(userId, load);
    return load;
  }

  private async loadUser(userId: string) {
    const user = await this.userRepo.findOne({
      where: { id: userId },
      relations: ['tenant'],
    });
    if (!user) return null;

    const [assignments, tenantBranches] = user.tenantId
      ? await Promise.all([
          this.outletAssignmentRepo.find({ where: { tenantId: user.tenantId, userId: user.id } }),
          this.branchRepo.find({ where: { tenantId: user.tenantId }, select: { id: true, isPrimary: true, active: true } as any, order: { createdAt: 'ASC' } as any }),
        ])
      : [[], []];
    const assignedIds = assignments.length
      ? assignments.map((assignment) => assignment.branchId)
      : user.branchId
        ? [user.branchId]
        : null;

    return Object.assign(user, {
      allowedBranchIds: assignedIds,
      outletRestricted: assignedIds !== null,
      tenantBranchIds: tenantBranches.map((branch) => branch.id),
      // Default outlet for writes when none is chosen: the primary, else the oldest.
      primaryBranchId: ((tenantBranches as any[]).find((b) => b.isPrimary && b.active !== false) || tenantBranches[0])?.id || null,
    });
  }

  /** Remove expired refresh tokens (called opportunistically on refresh). */
  async pruneExpired(): Promise<void> {
    await this.refreshTokenRepo
      .createQueryBuilder()
      .delete()
      .where('expiresAt < :now', { now: new Date() })
      .execute();
  }

  private fingerprint(rawToken: string): string {
    return crypto.createHash('sha256').update(rawToken).digest('hex');
  }
}

export { User } from './entities/user.entity';
