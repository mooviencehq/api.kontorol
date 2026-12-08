import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PlatformConfigService } from '../../modules/platform-config/platform-config.service';
import { PaymentAdapter, PaymentInitializeResult, PaymentVerifyResult } from './payment-adapter.interface';
import * as crypto from 'crypto';

@Injectable()
export class PaystackAdapter implements PaymentAdapter {
  readonly name = 'paystack';
  private readonly baseUrl = 'https://api.paystack.co';

  constructor(private config: ConfigService, private platformConfig: PlatformConfigService) {}

  private async secretKey() {
    return (await this.platformConfig.get('PAYSTACK_SECRET_KEY')) || this.config.get<string>('PAYSTACK_SECRET_KEY', '');
  }

  private async headers() {
    return {
      Authorization: `Bearer ${await this.secretKey()}`,
      'Content-Type': 'application/json',
    };
  }

  async initializeTransaction(params: {
    email: string;
    amount: number;
    currency?: string;
    callbackUrl?: string;
    reference?: string;
    metadata?: Record<string, any>;
  }): Promise<PaymentInitializeResult> {
    const res = await fetch(`${this.baseUrl}/transaction/initialize`, {
      method: 'POST',
      headers: await this.headers(),
      body: JSON.stringify({
        email: params.email,
        amount: Math.round(params.amount * 100), // kobo
        currency: params.currency || 'NGN',
        callback_url: params.callbackUrl,
        reference: params.reference,
        metadata: params.metadata,
      }),
    });
    const json: any = await res.json();
    if (!json.status) throw new Error(json.message || 'Paystack init failed');
    return {
      authorizationUrl: json.data.authorization_url,
      accessCode: json.data.access_code,
      reference: json.data.reference,
      provider: this.name,
    };
  }

  async verifyTransaction(reference: string): Promise<PaymentVerifyResult> {
    const res = await fetch(`${this.baseUrl}/transaction/verify/${encodeURIComponent(reference)}`, {
      method: 'GET',
      headers: await this.headers(),
    });
    const json: any = await res.json();
    if (!json.status) throw new Error(json.message || 'Paystack verify failed');
    const data = json.data;
    return {
      status: data.status === 'success' ? 'success' : data.status === 'abandoned' ? 'failed' : 'pending',
      reference: data.reference,
      amount: (data.amount || 0) / 100,
      currency: data.currency,
      provider: this.name,
      raw: data,
    };
  }

  async verifyWebhookSignature(payload: string, signature: string): Promise<boolean> {
    const key = await this.secretKey();
    const hash = crypto.createHmac('sha512', key).update(payload).digest('hex');
    return hash === signature;
  }
}