/**
 * Short-lived cache of the per-request user/access lookup done by the JWT
 * strategy. Any code that changes what a user may do (suspension, roles,
 * outlet assignment, tenant status, new outlets) must invalidate it so the
 * change applies immediately rather than after the TTL.
 */
export const ACCESS_CACHE_TTL_MS = 30_000;
const cache = new Map<string, { at: number; value: any }>();

export function getCachedAccess(userId: string): any | undefined {
  const hit = cache.get(userId);
  if (hit && Date.now() - hit.at < ACCESS_CACHE_TTL_MS) return hit.value;
  if (hit) cache.delete(userId);
  return undefined;
}

export function setCachedAccess(userId: string, value: any) {
  cache.set(userId, { at: Date.now(), value });
  if (cache.size > 5000) cache.delete(cache.keys().next().value as string);
}

export function invalidateUserAccess(userId?: string | null) {
  if (userId) cache.delete(userId);
}

export function invalidateTenantAccess(tenantId?: string | null) {
  if (!tenantId) return;
  for (const [key, entry] of cache) {
    if (entry.value?.tenantId === tenantId) cache.delete(key);
  }
}
