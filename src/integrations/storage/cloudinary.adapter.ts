import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PlatformConfigService } from '../../modules/platform-config/platform-config.service';
import { StorageAdapter, StorageUploadResult } from './storage-adapter.interface';
import * as crypto from 'crypto';

@Injectable()
export class CloudinaryAdapter implements StorageAdapter {
  readonly name = 'cloudinary';

  constructor(private config: ConfigService, private platformConfig: PlatformConfigService) {}

  private async cloudName() { return (await this.platformConfig.get('CLOUDINARY_CLOUD_NAME')) || this.config.get<string>('CLOUDINARY_CLOUD_NAME', ''); }
  private async apiKey() { return (await this.platformConfig.get('CLOUDINARY_API_KEY')) || this.config.get<string>('CLOUDINARY_API_KEY', ''); }
  private async apiSecret() { return (await this.platformConfig.get('CLOUDINARY_API_SECRET')) || this.config.get<string>('CLOUDINARY_API_SECRET', ''); }

  private async sign(params: Record<string, string | number>): Promise<string> {
    const secret = await this.apiSecret();
    const sorted = Object.keys(params)
      .sort()
      .map((k) => `${k}=${params[k]}`)
      .join('&');
    return crypto.createHash('sha1').update(sorted + secret).digest('hex');
  }

  async upload(params: {
    file: string;
    folder?: string;
    resourceType?: string;
    publicId?: string;
  }): Promise<StorageUploadResult> {
    const cloudName = await this.cloudName();
    const apiKey = await this.apiKey();
    const apiSecret = await this.apiSecret();
    if (!cloudName) throw new Error('Cloudinary cloud name is not configured');
    if (!apiKey) throw new Error('Cloudinary API key is not configured');
    if (!apiSecret) throw new Error('Cloudinary API secret is not configured');

    const timestamp = Math.floor(Date.now() / 1000);
    const signParams: Record<string, string | number> = { timestamp };
    if (params.folder) signParams.folder = params.folder;
    if (params.publicId) signParams.public_id = params.publicId;
    const signature = await this.sign(signParams);
    const resourceType = params.resourceType || 'image';
    const url = `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/upload`;

    const form = new FormData();
    form.append('file', params.file);
    form.append('api_key', apiKey);
    form.append('timestamp', String(timestamp));
    form.append('signature', signature);
    if (params.folder) form.append('folder', params.folder);
    if (params.publicId) form.append('public_id', params.publicId);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20_000);
    let res: Response;
    let json: any;
    try {
      res = await fetch(url, { method: 'POST', body: form, signal: controller.signal });
      const text = await res.text();
      try { json = text ? JSON.parse(text) : {} } catch { json = {} }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error('Cloudinary upload timed out');
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
    if (!res.ok) {
      throw new Error(`Cloudinary ${res.status}: ${json?.error?.message || 'Upload failed'}`);
    }
    return {
      url: json.secure_url,
      publicId: json.public_id,
      format: json.format,
      bytes: json.bytes,
      provider: this.name,
      raw: json,
    };
  }

  async delete(publicId: string): Promise<void> {
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = await this.sign({ public_id: publicId, timestamp });
    const cloudName = await this.cloudName();
    const apiKey = await this.apiKey();
    const url = `https://api.cloudinary.com/v1_1/${cloudName}/image/destroy`;
    const form = new FormData();
    form.append('public_id', publicId);
    form.append('api_key', apiKey);
    form.append('timestamp', String(timestamp));
    form.append('signature', signature);
    await fetch(url, { method: 'POST', body: form });
  }
}