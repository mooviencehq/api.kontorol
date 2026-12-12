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

  async getConfigurationStatus(): Promise<{ provider: string; configured: boolean; configurationError: string | null }> {
    const provider = await this.getProviderName();
    if (provider !== 'cloudinary') {
      return {
        provider,
        configured: false,
        configurationError: 'Cloudflare R2 adapter is not implemented',
      };
    }
    const cloudName = (await this.platformConfig.get('CLOUDINARY_CLOUD_NAME')) || this.config.get<string>('CLOUDINARY_CLOUD_NAME', '');
    const apiKey = (await this.platformConfig.get('CLOUDINARY_API_KEY')) || this.config.get<string>('CLOUDINARY_API_KEY', '');
    const apiSecret = (await this.platformConfig.get('CLOUDINARY_API_SECRET')) || this.config.get<string>('CLOUDINARY_API_SECRET', '');
    if (!cloudName) return { provider, configured: false, configurationError: 'Cloudinary cloud name is not configured' };
    if (!apiKey) return { provider, configured: false, configurationError: 'Cloudinary API key is not configured' };
    if (!apiSecret) return { provider, configured: false, configurationError: 'Cloudinary API secret is not configured' };
    return { provider, configured: true, configurationError: null };
  }
}