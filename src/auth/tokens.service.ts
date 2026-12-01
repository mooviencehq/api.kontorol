import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { JwtPayload } from './interfaces/jwt-payload.interface';
import { User } from './entities/user.entity';
import * as bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface RefreshTokenRecord {
  token: string;
  hashedToken: string;
  userId: string;
  expiresAt: Date;
  deviceId?: string;
  ipAddress?: string;
  userAgent?: string;
  createdAt: Date;
}

const REFRESH_TOKEN_EXPIRY_DAYS = 7;

@Injectable()
export class TokensService {
  constructor(
    private jwtService: JwtService,
    private configService: ConfigService,
  ) {}

  /**
   * Generate access and refresh tokens for a user
   */
  async generateTokens(
    user: User,
    deviceInfo?: { deviceId?: string; ipAddress?: string; userAgent?: string },
  ): Promise<TokenPair> {
    const accessPayload: JwtPayload = {
      sub: user.id,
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

    const accessToken = this.jwtService.sign(accessPayload, {
      expiresIn: '15m',
    });

    const refreshToken = uuidv4();
    const hashedRefreshToken = await bcrypt.hash(refreshToken, 10);

    const expiryMs = REFRESH_TOKEN_EXPIRY_DAYS * 24 * 60 * 60 * 1000;
    const expiresAt = new Date(Date.now() + expiryMs);

    // In production, store refresh token record in database
    // For now, we'll manage in-memory (use Redis/DB in production)
    const record: RefreshTokenRecord = {
      token: refreshToken,
      hashedToken: hashedRefreshToken,
      userId: user.id,
      expiresAt,
      deviceId: deviceInfo?.deviceId,
      ipAddress: deviceInfo?.ipAddress,
      userAgent: deviceInfo?.userAgent,
      createdAt: new Date(),
    };

    // Store refresh token (in production, use a proper store)
    await this.storeRefreshToken(record);

    return {
      accessToken,
      refreshToken,
      expiresIn: 900, // 15 minutes in seconds
    };
  }

  /**
   * Validate a refresh token and return the user if valid
   */
  async validateRefreshToken(refreshToken: string): Promise<User | null> {
    const record = await this.getRefreshTokenRecord(refreshToken);
    if (!record) {
      return null;
    }

    if (record.expiresAt < new Date()) {
      await this.deleteRefreshTokenRecord(record.token);
      return null;
    }

    // Verify the raw token matches the hashed version
    const isValid = await bcrypt.compare(refreshToken, record.hashedToken);
    if (!isValid) {
      return null;
    }

    // In production, fetch user from DB
    // This is a simplified version
    return TokensService.findById(record.userId);
  }

  /**
   * Revoke a refresh token (logout)
   */
  async revokeRefreshToken(refreshToken: string): Promise<boolean> {
    const record = await this.getRefreshTokenRecord(refreshToken);
    if (record) {
      await this.deleteRefreshTokenRecord(record.token);
      return true;
    }
    return false;
  }

  /**
   * Revoke all refresh tokens for a user (logout all devices)
   */
  async revokeUserTokens(userId: string): Promise<number> {
    // Count and delete all tokens for this user
    return await this.deleteRefreshTokensByUserId(userId);
  }

  /**
   * Validate user exists and is active
   */
  async validateUser(userId: string): Promise<User | null> {
    // In production: fetch from database
    return TokensService.findById(userId);
  }

  private static get userStore(): Map<string, any> {
    return (global as any).__authUsers || ((global as any).__authUsers = new Map<string, any>());
  }

  // ─── Private storage methods (replace with DB/Redis in production) ──

  private async storeRefreshToken(record: RefreshTokenRecord): Promise<void> {
    // In-memory store for demo - replace with database/Redis
    if (!global.__refreshTokens) {
      global.__refreshTokens = new Map<string, RefreshTokenRecord>();
    }
    global.__refreshTokens.set(record.token, record);
  }

  private async getRefreshTokenRecord(token: string): Promise<RefreshTokenRecord | null> {
    if (!global.__refreshTokens) {
      return null;
    }
    return global.__refreshTokens.get(token) || null;
  }

  private async deleteRefreshTokenRecord(token: string): Promise<void> {
    if (!global.__refreshTokens) {
      return;
    }
    global.__refreshTokens.delete(token);
  }

  private async deleteRefreshTokensByUserId(userId: string): Promise<number> {
    let count = 0;
    if (!global.__refreshTokens) {
      return 0;
    }
    for (const [key, record] of global.__refreshTokens.entries()) {
      if (record.userId === userId) {
        global.__refreshTokens.delete(key);
        count++;
      }
    }
    return count;
  }

  // ─── In-memory user store for demonstration ──────────────────────────

  // This should be replaced with actual database queries in production
  static setUser(user: User): void {
    this.userStore.set(user.id, user);
  }

  static findById(id: string): User | null {
    return this.userStore.get(id) || null;
  }
}

// Re-export User type for convenience
export { User } from './entities/user.entity';
