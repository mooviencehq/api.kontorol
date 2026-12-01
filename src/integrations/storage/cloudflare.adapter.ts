import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { StorageAdapter, StorageUploadResult } from './storage-adapter.interface';

@Injectable()
export class CloudflareAdapter implements StorageAdapter {
  readonly name = 'cloudflare';
  constructor(private config: ConfigService) {}
  async upload(params: any): Promise<StorageUploadResult> {
    throw new Error('Cloudflare R2 adapter not yet implemented');
  }
  async delete(publicId: string): Promise<void> {
    throw new Error('Cloudflare R2 adapter not yet implemented');
  }
}