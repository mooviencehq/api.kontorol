import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PlatformSetting } from './platform-setting.entity';
import { decryptSecret, encryptSecret, maskSecret } from '../../common/secret-box';

export interface PlatformConfigValue {
  key: string;
  value: string | null;
  category?: string;
  description?: string;
  secret?: boolean;
  source?: 'database' | 'environment' | 'default';
  isActive?: boolean;
}

/** Settings the admin console can edit, with their category, default and whether they're secret. */
export const PLATFORM_SETTING_DEFINITIONS: Array<{ key: string; category: string; description: string; secret?: boolean; default?: string }> = [
  { key: 'PLATFORM_NAME', category: 'general', description: 'Name shown in emails and the admin console', default: 'Kontorol' },
  { key: 'SUPPORT_EMAIL', category: 'general', description: 'Support address shown to businesses' },
  { key: 'MAINTENANCE_MODE', category: 'general', description: 'Show a maintenance banner to all businesses (true/false)', default: 'false' },
  { key: 'TRIAL_DAYS', category: 'billing', description: 'Free trial length for new businesses (days)', default: '14' },
  { key: 'PLATFORM_FEE_PERCENT', category: 'wallet', description: 'Fee kept from each online-store payment (%)', default: '1.5' },
  { key: 'WALLET_CLEARANCE_DAYS', category: 'wallet', description: 'Days before an online payment becomes withdrawable if the order is not marked delivered', default: '3' },
  { key: 'WALLET_MIN_WITHDRAWAL', category: 'wallet', description: 'Smallest withdrawal a business can request (NGN)', default: '1000' },
  { key: 'PAYMENT_PROVIDER', category: 'payments', description: 'Default payment provider (paystack or monnify)', default: 'paystack' },
  { key: 'PAYSTACK_SECRET_KEY', category: 'payments', description: 'Paystack secret key', secret: true },
  { key: 'PAYSTACK_PUBLIC_KEY', category: 'payments', description: 'Paystack public key' },
  { key: 'MONNIFY_API_KEY', category: 'payments', description: 'Monnify API key', secret: true },
  { key: 'MONNIFY_SECRET_KEY', category: 'payments', description: 'Monnify secret key', secret: true },
  { key: 'MONNIFY_CONTRACT_CODE', category: 'payments', description: 'Monnify contract code' },
  { key: 'MONNIFY_BASE_URL', category: 'payments', description: 'Monnify API base URL' },
  { key: 'EMAIL_PROVIDER', category: 'email', description: 'resend or smtp', default: 'resend' },
  { key: 'EMAIL_FROM', category: 'email', description: 'Sender address for platform emails' },
  { key: 'RESEND_API_KEY', category: 'email', description: 'Resend API key', secret: true },
  { key: 'CHOWDECK_API_BASE_URL', category: 'marketplace', description: 'Chowdeck merchant API base URL' },
  { key: 'STORE_ROOT_DOMAIN', category: 'storefront', description: 'Root domain for store subdomains (e.g. kontorol.store)' },
  { key: 'STORE_CNAME_TARGET', category: 'storefront', description: 'Host custom domains must CNAME to' },
  { key: 'AI_ASSISTANT_ENABLED', category: 'ai', description: 'Turn the business AI assistant on or off (true/false)', default: 'true' },
  { key: 'ANTHROPIC_API_KEY', category: 'ai', description: 'Anthropic API key used by the AI assistant (falls back to the ANTHROPIC_API_KEY environment variable)', secret: true },
  { key: 'AI_MODEL', category: 'ai', description: 'Claude model the assistant uses', default: 'claude-opus-5-5' },
];

/**
 * Platform settings: database first (editable in the admin console), then
 * environment variables, then defaults. Cached briefly in memory.
 */
@Injectable()
export class PlatformConfigService {
  private readonly logger = new Logger(PlatformConfigService.name);
  private readonly cache = new Map<string, { value: string | null; at: number }>();
  private static readonly TTL_MS = 60_000;

  constructor(
    private config: ConfigService,
    @InjectRepository(PlatformSetting) private repo: Repository<PlatformSetting>,
  ) {}

  async get(key: string): Promise<string | null> {
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < PlatformConfigService.TTL_MS) return hit.value;
    let value: string | null = null;
    try {
      const row = await this.repo.findOne({ where: { key } });
      if (row && row.value !== null && row.value !== '') value = row.secret ? decryptSecret(row.value) : row.value;
    } catch (error) {
      this.logger.warn(`Reading platform setting ${key} failed: ${(error as Error).message}`);
    }
    if (value === null) {
      const env = this.config.get<string | undefined>(key);
      value = env !== undefined && env !== '' ? env : PLATFORM_SETTING_DEFINITIONS.find((d) => d.key === key)?.default ?? null;
    }
    this.cache.set(key, { value, at: Date.now() });
    return value;
  }

  async getNumber(key: string, fallback: number): Promise<number> {
    const value = Number(await this.get(key));
    return Number.isFinite(value) ? value : fallback;
  }

  /** All editable settings, secrets masked. */
  async getAll(): Promise<PlatformConfigValue[]> {
    const rows = await this.repo.find();
    const byKey = new Map(rows.map((r) => [r.key, r]));
    return PLATFORM_SETTING_DEFINITIONS.map((def) => {
      const row = byKey.get(def.key);
      const env = this.config.get<string | undefined>(def.key);
      const raw = row?.value ? (def.secret ? decryptSecret(row.value) : row.value) : env || def.default || null;
      return {
        key: def.key,
        category: def.category,
        description: def.description,
        secret: Boolean(def.secret),
        value: def.secret ? maskSecret(raw) : raw,
        source: row?.value ? 'database' : env ? 'environment' : def.default ? 'default' : undefined,
      } as PlatformConfigValue;
    });
  }

  async set(key: string, value: string | null, userId?: string): Promise<void> {
    const def = PLATFORM_SETTING_DEFINITIONS.find((d) => d.key === key);
    const secret = Boolean(def?.secret);
    await this.repo.save(this.repo.create({
      key,
      value: value === null || value === '' ? null : secret ? encryptSecret(value) : value,
      category: def?.category || 'general',
      secret,
      updatedBy: userId,
    }));
    this.cache.delete(key);
  }
}
