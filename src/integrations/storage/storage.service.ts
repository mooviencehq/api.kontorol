import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CloudinaryAdapter } from './cloudinary.adapter';
import { CloudflareAdapter } from './cloudflare.adapter';
import { StorageAdapter } from './storage-adapter.interface';

@Injectable()
export class StorageService {
  private adapter: StorageAdapter;

  constructor(
    private config: ConfigService,
    private cloudinary: CloudinaryAdapter,
    private cloudflare: CloudflareAdapter,
  ) {
    const provider = (this.config.get<string>('STORAGE_PROVIDER') || 'cloudinary').toLowerCase();
    this.adapter = provider === 'cloudflare' ? this.cloudflare : this.cloudinary;
  }

  getAdapter(): StorageAdapter {
    return this.adapter;
  }

  getProviderName(): string {
    return this.adapter.name;
  }

  async upload(params: any) {
    return this.adapter.upload(params);
  }

  async delete(publicId: string) {
    return this.adapter.delete(publicId);
  }
}