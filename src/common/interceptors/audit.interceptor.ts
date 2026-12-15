import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { DataSource } from 'typeorm';

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
/** Noisy or sensitive routes that are not business actions. */
const SKIP = [/\/auth\//, /\/notifications\//, /\/webhook/, /\/payments\/webhook/, /\/store\//, /\/online-store\/public/];
const SECRET_KEYS = /password|secret|token|apikey|api_key|otp|code|pin|accountnumber/i;

/**
 * Records every successful or failed change made by an authenticated user
 * (who, what, which record, from where) in audit_logs. Writes are fire-and-
 * forget so auditing never slows down or breaks the request.
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AuditInterceptor.name);
  constructor(private readonly dataSource: DataSource) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const req = context.switchToHttp().getRequest();
    const method = String(req?.method || '').toUpperCase();
    const path: string = req?.route?.path || req?.path || '';
    if (!MUTATING.has(method) || !req?.user?.userId || SKIP.some((r) => r.test(req.originalUrl || path))) {
      return next.handle();
    }
    const write = (success: boolean, error?: any) => {
      const segments = path.replace(/^\/?api\/v\d+\//, '').split('/').filter(Boolean);
      const entityType = (segments[0] || 'unknown').slice(0, 100);
      const verb = segments.filter((s) => !s.startsWith(':')).slice(1).join('.') || ({ POST: 'create', PUT: 'update', PATCH: 'update', DELETE: 'delete' } as any)[method];
      const action = `${entityType}.${verb}`.toUpperCase().replace(/[^A-Z0-9_.]/g, '_').slice(0, 100);
      const rawId = req.params?.id || req.params?.userId || req.params?.branchId || null;
      // Only real UUIDs go in the uuid column; a bad URL param must not drop the audit row.
      const entityId = rawId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(rawId)) ? rawId : null;
      const body = this.redact(req.body);
      this.dataSource.query(
        `INSERT INTO audit_logs (id, "tenantId", "userId", action, "entityType", "entityId", description, changes, "ipAddress", "userAgent", success, "createdAt")
         VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())`,
        [
          req.user.tenantId || null,
          req.user.userId,
          action,
          entityType,
          entityId,
          `${method} ${path}${success ? '' : ` failed: ${String(error?.message || error).slice(0, 200)}`}`,
          body ? JSON.stringify(body).slice(0, 4000) : null,
          String(req.headers?.['x-forwarded-for'] || req.ip || '').split(',')[0].trim().slice(0, 50) || null,
          String(req.headers?.['user-agent'] || '').slice(0, 255) || null,
          success,
        ],
      ).catch((e) => this.logger.debug(`audit write skipped: ${e.message}`));
    };
    return next.handle().pipe(tap({ next: () => write(true), error: (e) => write(false, e) }));
  }

  private redact(value: any, depth = 0): any {
    if (!value || typeof value !== 'object' || depth > 3) return value;
    if (Array.isArray(value)) return value.slice(0, 20).map((v) => this.redact(v, depth + 1));
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, SECRET_KEYS.test(k) ? '[redacted]' : this.redact(v, depth + 1)]));
  }
}
