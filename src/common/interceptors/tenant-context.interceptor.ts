import {
  CallHandler,
  ExecutionContext,
  ForbiddenException,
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
        request.body.tenantId = user.tenantId;
      }
      if (request.query && typeof request.query === 'object') {
        request.query.tenantId = user.tenantId;
      }
      request.tenantId = user.tenantId;

      const bodyBranchId = request.body?.branchId;
      const queryBranchId = request.query?.branchId;
      if (bodyBranchId && queryBranchId && bodyBranchId !== queryBranchId) {
        throw new ForbiddenException('Conflicting outlet selection');
      }

      const requestedBranchId = queryBranchId || bodyBranchId;
      const tenantBranchIds: string[] = user.tenantBranchIds || [];
      const assignedBranchIds: string[] | null = user.outletIds || null;
      let branchId = requestedBranchId;

      if (branchId && !tenantBranchIds.includes(branchId)) {
        throw new ForbiddenException('Outlet does not belong to this business');
      }
      if (branchId && assignedBranchIds && !assignedBranchIds.includes(branchId)) {
        throw new ForbiddenException('You are not assigned to this outlet');
      }

      if (!branchId && assignedBranchIds?.length) {
        branchId = assignedBranchIds.includes(user.branchId)
          ? user.branchId
          : assignedBranchIds[0];
      }
      // Unrestricted users (owners) writing without an outlet selected act on the
      // primary outlet, so new stock, sales and registers are never outlet-less.
      // Reads stay unscoped so "all outlets" views keep working.
      if (!branchId && !assignedBranchIds && user.primaryBranchId
        && (request.method !== 'GET' || tenantBranchIds.length === 1)) {
        branchId = user.primaryBranchId;
      }

      if (branchId) {
        if (request.body && typeof request.body === 'object') request.body.branchId = branchId;
        if (request.query && typeof request.query === 'object') request.query.branchId = branchId;
        request.branchId = branchId;
        user.activeBranchId = branchId;
      }
    }

    return next.handle();
  }
}
