import { ConfigService } from '@nestjs/config';

/**
 * Single source of truth for JWT configuration.
 *
 * Signing (JwtModule) and verification (JwtStrategy) must always resolve the
 * same secret; previously each used a different hard-coded fallback, which
 * silently invalidated every token whenever JWT_SECRET was unset.
 */
export const JWT_SECRET_FALLBACK = 'kontorol-dev-secret-change-in-production';

export function getJwtSecret(configService: ConfigService): string {
  return configService.get<string>('JWT_SECRET') || JWT_SECRET_FALLBACK;
}

export function getAccessTokenExpiry(configService: ConfigService): string {
  return configService.get<string>('JWT_ACCESS_EXPIRY') || '15m';
}

/**
 * jsonwebtoken types narrow `expiresIn` to its own StringValue union, which a
 * plain config string cannot satisfy. All call sites share this cast.
 */
export function getAccessTokenExpiryOptions(configService: ConfigService): { expiresIn: any } {
  return { expiresIn: getAccessTokenExpiry(configService) };
}

/** Convert a duration such as 15m / 1h / 900s into seconds (default 15m). */
export function expiryToSeconds(expiry: string): number {
  const match = /^(\d+)\s*(s|m|h|d)?$/i.exec(String(expiry).trim());
  if (!match) return 900;
  const value = Number(match[1]);
  const unit = (match[2] || 's').toLowerCase();
  const factor = unit === 'm' ? 60 : unit === 'h' ? 3600 : unit === 'd' ? 86400 : 1;
  return value * factor;
}

/** Purpose claim carried by the short-lived token issued between OTP and MFA. */
export const MFA_CHALLENGE_PURPOSE = 'mfa_challenge';
