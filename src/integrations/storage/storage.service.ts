import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PlatformConfigService } from '../../modules/platform-config/platform-config.service';
import { CloudinaryAdapter } from './cloudinary.adapter';
import { CloudflareAdapter } from './cloudflare.adapter';
import { StorageAdapter } from './storage-adapter.interface';

@Injectable()
export class StorageService {
  constructor(
    private config: ConfigService,
    private platformConfig: PlatformConfigService,
    private cloudinary: CloudinaryAdapter,
    private cloudflare: CloudflareAdapter,
  ) {}

  async getAdapter(): Promise<StorageAdapter> {
    const provider = (await this.platformConfig.get('STORAGE_PROVIDER')) || this.config.get<string>('STORAGE_PROVIDER') || 'cloudinary';
    return provider.toLowerCase() === 'cloudflare' ? this.cloudflare : this.cloudinary;
  }

  async getProviderName(): Promise<string> {
    return (await this.getAdapter()).name;
  }

  async upload(params: any) {
    return (await this.getAdapter()).upload(params);
  }

  async delete(publicId: string) {
    return (await this.getAdapter()).delete(publicId);
  }
}