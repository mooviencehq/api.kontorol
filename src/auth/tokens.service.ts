import { Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { JwtPayload } from './interfaces/jwt-payload.interface';
import { User, RefreshToken } from './entities/user.entity';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

const REFRESH_TOKEN_EXPIRY_DAYS = 7;

@Injectable()
export class TokensService {
  constructor(
    private jwtService: JwtService,
    @InjectRepository(RefreshToken)
    private refreshTokenRepo: Repository<RefreshToken>,
    @InjectRepository(User)
    private userRepo: Repository<User>,
  ) {}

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

    return { accessToken, refreshToken, expiresIn: 900 };
  }

  signAccessToken(user: User): string {
    const payload: JwtPayload = {
      sub: user.id,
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

    return this.jwtService.sign(payload, { expiresIn: '15m' });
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

    await this.refreshTokenRepo.delete(record.id);

    if (record.expiresAt < new Date()) return null;
    if (!record.user || record.user.suspended) return null;

    return this.generateTokens(record.user, {
      deviceId: record.deviceId,
      ipAddress: record.ipAddress,
      userAgent: record.userAgent,
    });
  }

  async revokeRefreshToken(refreshToken: string): Promise<boolean> {
    const result = await this.refreshTokenRepo.delete({ token: this.fingerprint(refreshToken) });
    return (result.affected || 0) > 0;
  }

  async revokeUserTokens(userId: string): Promise<number> {
    const result = await this.refreshTokenRepo.delete({ userId });
    return result.affected || 0;
  }

  /**
   * Load the user behind a JWT, including the tenant needed for scoping.
   */
  async validateUser(userId: string): Promise<User | null> {
    return this.userRepo.findOne({
      where: { id: userId },
      relations: ['tenant'],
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
