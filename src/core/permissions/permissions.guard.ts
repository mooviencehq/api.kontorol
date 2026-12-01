import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { BusinessRole } from '../roles/roles.enum';
import { PermissionService } from './permission.service';

export interface AuthRequest {
  user: {
    userId: string;
    email: string;
    roles: BusinessRole[];
    permissions: string[];
    tenantId?: string;
    tenantSlug?: string;
    businessName?: string;
  };
  tenant?: {
    tenantId: string;
    tenantSlug: string;
    businessName: string;
  };
  requestId: string;
}

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private jwtService: JwtService,
    private permissionService: PermissionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredRoles = this.reflector.getAllAndOverride<BusinessRole[]>('roles', [
      context.getHandler(),
      context.getClass(),
    ]);

    const requiredPermissions = this.reflector.getAllAndOverride<string[]>('permissions', [
      context.getHandler(),
      context.getClass(),
    ]);

    const requireAllPermissions = this.reflector.getAllAndOverride<string[]>('requireAllPermissions', [
      context.getHandler(),
      context.getClass(),
    ]);

    // Routes without role/permission metadata are public (auth handled by
    // dedicated guards such as JwtAuthGuard/LocalAuthGuard where required).
    const hasRoleRules = !!requiredRoles && requiredRoles.length > 0;
    const hasPermissionRules = !!requiredPermissions && requiredPermissions.length > 0;
    if (!hasRoleRules && !hasPermissionRules) {
      return true;
    }

    const request = context.switchToHttp().getRequest() as AuthRequest;
    const user = request.user;

    // No authentication context = reject
    if (!user) {
      throw new ForbiddenException('Authentication required');
    }

    // Role check
    if (requiredRoles && requiredRoles.length > 0) {
      const hasRole = requiredRoles.some((r) => user.roles.includes(r));
      if (!hasRole) {
        throw new ForbiddenException('Insufficient role');
      }
    }

    // Permission check
    if (requiredPermissions && requiredPermissions.length > 0) {
      const userPermissions = user.permissions || [];
      if (requireAllPermissions && requireAllPermissions.length > 0) {
        const allRequired = [...requiredPermissions, ...requireAllPermissions];
        const hasWildcard = userPermissions.includes('*');
        const hasAll = allRequired.every((p) => userPermissions.includes(p));
        if (!hasWildcard && !hasAll) {
          throw new ForbiddenException('Missing required permissions');
        }
      } else {
        const hasWildcard = userPermissions.includes('*');
        const hasAny = requiredPermissions.some((p) => userPermissions.includes(p));
        if (!hasWildcard && !hasAny) {
          throw new ForbiddenException('Missing required permissions');
        }
      }
    }

    return true;
  }
}

/**
 * Guard that only checks if user is authenticated
 * (used for endpoints that need user context but no specific role)
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private jwtService: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest() as AuthRequest;
    const user = request.user;

    if (!user) {
      throw new ForbiddenException('Authentication required');
    }

    return true;
  }
}
