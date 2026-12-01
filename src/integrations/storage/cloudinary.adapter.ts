import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { StorageAdapter, StorageUploadResult } from './storage-adapter.interface';
import * as crypto from 'crypto';

@Injectable()
export class CloudinaryAdapter implements StorageAdapter {
  readonly name = 'cloudinary';
  private readonly cloudName: string;
  private readonly apiKey: string;
  private readonly apiSecret: string;

  constructor(private config: ConfigService) {
    this.cloudName = this.config.get<string>('CLOUDINARY_CLOUD_NAME', '');
    this.apiKey = this.config.get<string>('CLOUDINARY_API_KEY', '');
    this.apiSecret = this.config.get<string>('CLOUDINARY_API_SECRET', '');
  }

  private sign(params: Record<string, string | number>): string {
    const sorted = Object.keys(params)
      .sort()
      .map((k) => `${k}=${params[k]}`)
      .join('&');
    return crypto.createHash('sha1').update(sorted + this.apiSecret).digest('hex');
  }

  async upload(params: {
    file: string;
    folder?: string;
    resourceType?: string;
    publicId?: string;
  }): Promise<StorageUploadResult> {
    const timestamp = Math.floor(Date.now() / 1000);
    const signParams: Record<string, string | number> = { timestamp };
    if (params.folder) signParams.folder = params.folder;
    if (params.publicId) signParams.public_id = params.publicId;
    const signature = this.sign(signParams);

    const resourceType = params.resourceType || 'image';
    const url = `https://api.cloudinary.com/v1_1/${this.cloudName}/${resourceType}/upload`;

    const form = new FormData();
    form.append('file', params.file);
    form.append('api_key', this.apiKey);
    form.append('timestamp', String(timestamp));
    form.append('signature', signature);
    if (params.folder) form.append('folder', params.folder);
    if (params.publicId) form.append('public_id', params.publicId);

    const res = await fetch(url, { method: 'POST', body: form });
    const json: any = await res.json();
    if (!res.ok) throw new Error(json?.error?.message || 'Cloudinary upload failed');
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
    const signature = this.sign({ public_id: publicId, timestamp });
    const url = `https://api.cloudinary.com/v1_1/${this.cloudName}/image/destroy`;
    const form = new FormData();
    form.append('public_id', publicId);
    form.append('api_key', this.apiKey);
    form.append('timestamp', String(timestamp));
    form.append('signature', signature);
    await fetch(url, { method: 'POST', body: form });
  }
}