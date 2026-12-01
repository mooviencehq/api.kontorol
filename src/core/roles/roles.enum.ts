/**
 * Business roles matching the frontend roles.ts
 * One enum for the whole backend, referenced by auth/ permission decorators.
 */
export enum BusinessRole {
  BUSINESS_OWNER = 'business_owner',
  BRANCH_MANAGER = 'branch_manager',
  CASHIER = 'cashier',
  INVENTORY_OFFICER = 'inventory_officer',
  ACCOUNTANT = 'accountant',
  PROCUREMENT_OFFICER = 'procurement_officer',
  SALES_REPRESENTATIVE = 'sales_representative',
  AUDITOR = 'auditor',
  PLATFORM_ADMIN = 'platform_admin',
  SUPPORT_AGENT = 'support_agent',
  BILLING_ADMIN = 'billing_admin',
}

export const BUSINESS_ROLES: BusinessRole[] = [
  BusinessRole.BUSINESS_OWNER,
  BusinessRole.BRANCH_MANAGER,
  BusinessRole.CASHIER,
  BusinessRole.INVENTORY_OFFICER,
  BusinessRole.ACCOUNTANT,
  BusinessRole.PROCUREMENT_OFFICER,
  BusinessRole.SALES_REPRESENTATIVE,
  BusinessRole.AUDITOR,
];

export const PLATFORM_ROLES: BusinessRole[] = [
  BusinessRole.PLATFORM_ADMIN,
  BusinessRole.SUPPORT_AGENT,
  BusinessRole.BILLING_ADMIN,
];

export const ROLE_LABELS: Record<BusinessRole, string> = {
  [BusinessRole.BUSINESS_OWNER]: 'Business owner',
  [BusinessRole.BRANCH_MANAGER]: 'Branch manager',
  [BusinessRole.CASHIER]: 'Cashier / POS operator',
  [BusinessRole.INVENTORY_OFFICER]: 'Inventory officer',
  [BusinessRole.ACCOUNTANT]: 'Accountant',
  [BusinessRole.PROCUREMENT_OFFICER]: 'Procurement officer',
  [BusinessRole.SALES_REPRESENTATIVE]: 'Sales representative',
  [BusinessRole.AUDITOR]: 'Auditor',
  [BusinessRole.PLATFORM_ADMIN]: 'Platform admin',
  [BusinessRole.SUPPORT_AGENT]: 'Support agent',
  [BusinessRole.BILLING_ADMIN]: 'Billing administrator',
};
