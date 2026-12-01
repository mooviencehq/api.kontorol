import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';

/**
 * Propagates the authenticated user's tenant onto the request body/query so
 * tenant-scoped handlers and CQRS commands can rely on a single source of
 * truth without trusting client-supplied tenant IDs.
 *
 * Runs after guards, so `request.user` is populated by JwtAuthGuard.
 */
@Injectable()
export class TenantContextInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (user && user.tenantId) {
      if (request.body && typeof request.body === 'object') {
        request.body.tenantId = request.body.tenantId || user.tenantId;
      }
      if (request.query && typeof request.query === 'object') {
        request.query.tenantId = request.query.tenantId || user.tenantId;
      }
      request.tenantId = user.tenantId;
    }

    return next.handle();
  }
}
