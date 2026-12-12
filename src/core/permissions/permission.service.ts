import { Injectable } from '@nestjs/common';
import { BusinessRole } from '../roles/roles.enum';

/**
 * Maps business roles to granular permission strings.
 * These permissions are embedded in the JWT and checked by PermissionsGuard.
 *
 * Format: { domain_action } e.g. 'products.create', 'invoices.view'
 */
@Injectable()
export class PermissionService {
  /**
   * Get all permissions for a given role
   */
  getPermissionsForRole(role: BusinessRole): string[] {
    return PERMISSIONS_BY_ROLE[role] || [];
  }

  /**
   * Get all permissions for multiple roles
   */
  getAllPermissionsForRoles(roles: BusinessRole[]): string[] {
    const all: string[] = [];
    roles.forEach((r) => {
      all.push(...this.getPermissionsForRole(r));
    });
    return [...new Set(all)];
  }

  /**
   * Check if a set of permissions includes all required
   */
  hasPermissions(userPermissions: string[], required: string[]): boolean {
    return required.every((p) => userPermissions.includes(p));
  }

  /**
   * Check if a set of permissions includes any required
   */
  hasAnyPermission(userPermissions: string[], required: string[]): boolean {
    return required.some((p) => userPermissions.includes(p));
  }

  /**
   * Build the full permission set for a user from their roles
   */
  buildUserPermissions(roles: BusinessRole[]): string[] {
    return this.getAllPermissionsForRoles(roles);
  }

  getDefinedPermissions(): string[] {
    return [...new Set(Object.values(PERMISSIONS_BY_ROLE).flat())].filter((permission) => permission !== '*');
  }

  getAllowedPermissionsForRoles(roles: BusinessRole[]): string[] {
    const rolePermissions = this.getAllPermissionsForRoles(roles);
    if (rolePermissions.includes('*')) return this.getDefinedPermissions();
    return rolePermissions;
  }
}

// ─── Permission definitions ───────────────────────────────────────────

const PERMISSIONS_BY_ROLE: Record<BusinessRole, string[]> = {
  [BusinessRole.BUSINESS_OWNER]: [
    'dashboard.view',
    'dashboard.manage',

    'products.view', 'products.create', 'products.edit', 'products.delete', 'products.import', 'products.export',
    'categories.view', 'categories.create', 'categories.edit', 'categories.delete',
    'brands.view', 'brands.create', 'brands.edit', 'brands.delete',
    'units.view', 'units.create', 'units.edit', 'units.delete',
    'bundles.view', 'bundles.create', 'bundles.edit', 'bundles.delete',

    'inventory.view', 'inventory.stockIn', 'inventory.stockOut', 'inventory.transfer', 'inventory.adjust', 'inventory.stockCount', 'inventory.damaged', 'inventory.expired', 'inventory.valuations',
    'inventory.history',

    'pos.sales', 'pos.salesHold', 'pos.salesResume', 'pos.salesRefund', 'pos.receipts',
    'pos.cashRegisterOpen', 'pos.cashRegisterManage', 'pos.cashRegisterReconcile',
    'pos.discounts', 'pos.coupons', 'pos.giftCards',
    'pos.barcode', 'pos.qrCode',

    'orders.view', 'orders.create', 'orders.edit', 'orders.cancel', 'orders.refund',
    'orders.markReady', 'orders.markFulfilled',
    'orders.printReceipt',

    'customers.view', 'customers.create', 'customers.edit', 'customers.delete',
    'customers.groups', 'customers.loyalty', 'customers.statements', 'customers.credit',

    'suppliers.view', 'suppliers.create', 'suppliers.edit', 'suppliers.delete',
    'suppliers.payments', 'suppliers.statements', 'suppliers.balances',

    'purchases.view', 'purchases.create', 'purchases.edit', 'purchases.approve', 'purchases.receive', 'purchases.return',
    'purchases.history',

    'expenses.view', 'expenses.create', 'expenses.edit', 'expenses.delete',
    'income.view', 'income.create', 'income.edit', 'income.delete',
    'journal.view', 'journal.create', 'journal.edit',
    'bankReconciliation.view', 'bankReconciliation.manage',
    'tax.view', 'tax.reports',
    'financialDashboard',

    'onlineStore.manage', 'onlineStore.pricing', 'onlineStore.visibility', 'onlineStore.deliveryZones',
    'onlineStore.orders', 'onlineStore.fulfillment',
    'onlineStore.payments',

    'marketplace.manage', 'marketplace.sync', 'marketplace.markup',
    'marketplace.orders', 'marketplace.markReady',

    'missedSales.view', 'missedSales.match', 'missedSales.stock',
    'missedSales.catalogue',

    'reports.view', 'reports.sales', 'reports.inventory', 'reports.customers', 'reports.suppliers',
    'reports.purchases', 'reports.profit', 'reports.tax', 'reports.export',

    'team.manage', 'team.invite', 'team.roles', 'team.permissions', 'team.outlets',
    'team.suspend', 'team.reactivate',

    'tenant.manage', 'tenant.branches', 'tenant.tax', 'tenant.receipts',
    'tenant.branding', 'tenant.subscription',
    'tenant.settings',

    'analytics.view',

    'audit.logs.view',

    'notifications.manage',
    'notifications.view',

    'users.view', 'users.create', 'users.edit', 'users.suspend',

    'settings.view', 'settings.edit',

    'health.check',

    '*',
  ],

  [BusinessRole.BRANCH_MANAGER]: [
    'dashboard.view',
    'dashboard.manage',

    'products.view',

    'inventory.view', 'inventory.stockIn', 'inventory.stockOut', 'inventory.transfer', 'inventory.adjust', 'inventory.stockCount',
    'inventory.damaged', 'inventory.expired',
    'inventory.history',

    'pos.sales', 'pos.salesHold', 'pos.salesResume', 'pos.receipts',
    'pos.cashRegisterOpen', 'pos.cashRegisterManage', 'pos.cashRegisterReconcile',

    'orders.view', 'orders.create', 'orders.edit', 'orders.cancel', 'orders.refund',
    'orders.printReceipt',

    'customers.view', 'customers.create', 'customers.edit',
    'customers.credit',

    'suppliers.view',
    'suppliers.balances',

    'purchases.view', 'purchases.create', 'purchases.edit', 'purchases.approve', 'purchases.receive', 'purchases.return',

    'expenses.view', 'expenses.create', 'expenses.edit', 'expenses.delete',
    'income.view', 'income.create', 'income.edit',
    'financialDashboard',

    'team.manage', 'team.invite', 'team.roles', 'team.outlets',
    'team.suspend', 'team.reactivate',

    'reports.view', 'reports.sales', 'reports.inventory', 'reports.customers', 'reports.suppliers',
    'reports.purchases', 'reports.export',

    'tenant.branches', 'tenant.tax', 'tenant.receipts', 'tenant.branding',
    'tenant.settings',

    'audit.logs.view',
    'notifications.manage',
    'notifications.view',

    'health.check',
  ],

  [BusinessRole.CASHIER]: [
    'dashboard.view',

    'pos.sales', 'pos.salesHold', 'pos.salesResume', 'pos.receipts',
    'pos.cashRegisterOpen', 'pos.cashRegisterManage',
    'pos.discounts',

    'orders.view', 'orders.create',
    'orders.printReceipt',

    'customers.view', 'customers.create',

    'inventory.view',
    'inventory.history',

    'reports.view', 'reports.sales', 'reports.export',

    'audit.logs.view',
  ],

  [BusinessRole.INVENTORY_OFFICER]: [
    'dashboard.view',

    'products.view',

    'inventory.view', 'inventory.stockIn', 'inventory.stockOut', 'inventory.transfer', 'inventory.adjust',
    'inventory.stockCount', 'inventory.damaged', 'inventory.expired',
    'inventory.history',

    'products.create', 'products.edit', 'products.delete',
    'categories.view', 'categories.create', 'categories.edit', 'categories.delete',
    'brands.view', 'brands.create', 'brands.edit',
    'units.view', 'units.create', 'units.edit',
    'bundles.view', 'bundles.create', 'bundles.edit',

    'barcode.generate', 'qrCode.generate',

    'purchases.view', 'purchases.receive',

    'reports.view', 'reports.inventory', 'reports.export',

    'audit.logs.view',
  ],

  [BusinessRole.ACCOUNTANT]: [
    'dashboard.view',

    'expenses.view', 'expenses.create', 'expenses.edit', 'expenses.delete',
    'income.view', 'income.create', 'income.edit', 'income.delete',
    'journal.view', 'journal.create', 'journal.edit',
    'bankReconciliation.view', 'bankReconciliation.manage',
    'tax.view', 'tax.reports',
    'financialDashboard',

    'reports.view', 'reports.sales', 'reports.profit', 'reports.tax', 'reports.export',

    'customers.view', 'customers.statements', 'customers.credit',
    'suppliers.view', 'suppliers.statements', 'suppliers.balances',
    'suppliers.payments',

    'team.view',

    'audit.logs.view',
  ],

  [BusinessRole.PROCUREMENT_OFFICER]: [
    'dashboard.view',

    'products.view', 'products.create', 'products.edit',

    'inventory.view', 'inventory.stockIn', 'inventory.transfer', 'inventory.adjust',
    'inventory.history',

    'suppliers.view', 'suppliers.create', 'suppliers.edit', 'suppliers.delete',
    'suppliers.payments', 'suppliers.statements', 'suppliers.balances',

    'purchases.view', 'purchases.create', 'purchases.edit', 'purchases.approve', 'purchases.receive', 'purchases.return',
    'purchases.history',

    'reports.view', 'reports.purchases', 'reports.suppliers', 'reports.export',

    'team.view',

    'audit.logs.view',
  ],

  [BusinessRole.SALES_REPRESENTATIVE]: [
    'dashboard.view',

    'customers.view', 'customers.create', 'customers.edit',
    'customers.groups', 'customers.loyalty', 'customers.statements', 'customers.credit',

    'orders.view', 'orders.create', 'orders.edit',
    'orders.markFulfilled',

    'products.view',

    'inventory.view',

    'reports.view', 'reports.sales', 'reports.customers', 'reports.export',

    'audit.logs.view',
  ],

  [BusinessRole.AUDITOR]: [
    'dashboard.view',

    'products.view',
    'inventory.view', 'inventory.history',
    'orders.view',
    'customers.view',
    'suppliers.view',
    'purchases.view',
    'expenses.view', 'income.view',
    'journal.view',

    'reports.view', 'reports.sales', 'reports.inventory', 'reports.customers', 'reports.suppliers',
    'reports.purchases', 'reports.profit', 'reports.tax',
    'reports.export',

    'team.view',
    'audit.logs.view', 'audit.logs.full',
    'notifications.view',

    'settings.view',
  ],

  [BusinessRole.PLATFORM_ADMIN]: [
    '*',
  ],

  [BusinessRole.SUPPORT_AGENT]: [
    'support.view', 'support.manage',
    'support.suspend',
    'tenant.view',
    'audit.logs.view',
    'health.check',
  ],

  [BusinessRole.BILLING_ADMIN]: [
    'dashboard.view',
    'tenant.subscription', 'tenant.billing',
    'tenant.view',
    'support.view',
    'reports.view', 'reports.sales', 'reports.profit', 'reports.export',
    'audit.logs.view',
  ],
};
