import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface PlatformConfigValue {
  key: string;
  value: string | null;
  category?: string;
  description?: string;
  isActive?: boolean;
}

@Injectable()
export class PlatformConfigService {
  private readonly cache = new Map<string, string | null>();

  constructor(private config: ConfigService) {}

  async get(key: string): Promise<string | null> {
    if (this.cache.has(key)) return this.cache.get(key)!;
    const value = this.config.get<string | undefined>(key);
    const resolved = value !== undefined ? value : null;
    this.cache.set(key, resolved);
    return resolved;
  }

  async getAll(): Promise<PlatformConfigValue[]> {
    return [];
  }

  async set(key: string, value: string | null): Promise<void> {
    this.cache.set(key, value);
  }
}
