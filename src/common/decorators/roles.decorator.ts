import { SetMetadata } from '@nestjs/common';
import { BusinessRole } from '../../core/roles/roles.enum';

/**
 * Role-based access decorator.
 * Usage: @Roles('business_owner', 'branch_manager')
 */
export const Roles = (...roles: BusinessRole[]) =>
  SetMetadata('roles', roles);

/**
 * Permission-based access decorator.
 * Usage: @Permissions('products.create', 'products.edit')
 */
export const Permissions = (...permissions: string[]) =>
  SetMetadata('permissions', permissions);

/**
 * Combined decorator: require ALL specified permissions
 */
export const RequireAllPermissions = (...permissions: string[]) =>
  SetMetadata('requireAllPermissions', permissions);
