import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';

interface HitBucket {
  count: number;
  resetAt: number;
}

/**
 * Small in-memory rate limiter for auth endpoints (login, OTP verification,
 * password reset). Intentionally dependency-free: it protects a single process,
 * which is the common deployment for this API. Put a shared store (Redis) behind
 * the same interface if the API is ever scaled horizontally.
 *
 * Configure with AUTH_RATE_LIMIT_WINDOW_MS (default 60000) and
 * AUTH_RATE_LIMIT_MAX (default 10).
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private static readonly buckets = new Map<string, HitBucket>();

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const windowMs = Number(process.env.AUTH_RATE_LIMIT_WINDOW_MS) || 60_000;
    const max = Number(process.env.AUTH_RATE_LIMIT_MAX) || 10;

    const ip = request.ip || request.socket?.remoteAddress || 'unknown';
    const key = `${ip}:${request.method}:${request.route?.path || request.originalUrl || request.url}`;

    const now = Date.now();
    const bucket = RateLimitGuard.buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      RateLimitGuard.prune(now);
      RateLimitGuard.buckets.set(key, { count: 1, resetAt: now + windowMs });
      return true;
    }

    bucket.count += 1;
    if (bucket.count > max) {
      throw new HttpException(
        'Too many attempts. Please wait a moment and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }

  private static prune(now: number): void {
    if (RateLimitGuard.buckets.size < 5_000) return;
    for (const [key, bucket] of RateLimitGuard.buckets) {
      if (bucket.resetAt <= now) RateLimitGuard.buckets.delete(key);
    }
  }
}
