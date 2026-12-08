/**
 * Subscription plan catalogue.
 *
 * Plans are a platform-wide concept: each tenant is on exactly one plan, and the
 * plan's limits are enforced when branches or team members are added. Prices are
 * informational — payment capture is handled by the payments integration and is
 * intentionally not part of this module.
 */

export type PlanName = 'Starter' | 'Essentials' | 'Growth' | 'Enterprise';

export interface PlanLimits {
  /** Max branches/outlets; null means unlimited. */
  branches: number | null;
  /** Max team members; null means unlimited. */
  users: number | null;
}

export interface PlanDefinition {
  name: PlanName;
  description: string;
  /** Price per cycle in NGN; null means custom pricing. */
  price: number | null;
  cycleDays: number;
  limits: PlanLimits;
  features: string[];
}

export const PLAN_NAMES: PlanName[] = ['Starter', 'Essentials', 'Growth', 'Enterprise'];

export const PLAN_CATALOGUE: PlanDefinition[] = [
  {
    name: 'Starter',
    description: 'One outlet getting off the ground.',
    price: 0,
    cycleDays: 30,
    limits: { branches: 1, users: 3 },
    features: ['1 outlet', 'Up to 3 team members', 'POS and inventory', 'Basic reports'],
  },
  {
    name: 'Essentials',
    description: 'A small chain finding its rhythm.',
    price: 15000,
    cycleDays: 30,
    limits: { branches: 3, users: 10 },
    features: ['Up to 3 outlets', 'Up to 10 team members', 'Online store', 'Tax and receipt controls'],
  },
  {
    name: 'Growth',
    description: 'Multi-outlet operations that need depth.',
    price: 35000,
    cycleDays: 30,
    limits: { branches: 10, users: 50 },
    features: ['Up to 10 outlets', 'Up to 50 team members', 'Marketplace channels', 'Advanced reporting'],
  },
  {
    name: 'Enterprise',
    description: 'Custom contracts for large networks.',
    price: null,
    cycleDays: 30,
    limits: { branches: null, users: null },
    features: ['Unlimited outlets', 'Unlimited team members', 'Priority support', 'Custom integrations'],
  },
];

const BY_NAME = new Map<PlanName, PlanDefinition>(PLAN_CATALOGUE.map((plan) => [plan.name, plan]));

export function normalizePlanName(value?: string | null): PlanName {
  const match = PLAN_NAMES.find((name) => name.toLowerCase() === String(value || '').toLowerCase());
  return match || 'Starter';
}

export function getPlanDefinition(value?: string | null): PlanDefinition {
  return BY_NAME.get(normalizePlanName(value)) || BY_NAME.get('Starter')!;
}

/** True when `current` is within `limit` (null limit means unlimited). */
export function isWithinLimit(limit: number | null, current: number): boolean {
  return limit === null || current < limit;
}

export function formatLimit(limit: number | null): string {
  return limit === null ? 'Unlimited' : String(limit);
}
