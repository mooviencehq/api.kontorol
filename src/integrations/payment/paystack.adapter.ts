import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentAdapter, PaymentInitializeResult, PaymentVerifyResult } from './payment-adapter.interface';
import * as crypto from 'crypto';

@Injectable()
export class PaystackAdapter implements PaymentAdapter {
  readonly name = 'paystack';
  private readonly secretKey: string;
  private readonly baseUrl = 'https://api.paystack.co';

  constructor(private config: ConfigService) {
    this.secretKey = this.config.get<string>('PAYSTACK_SECRET_KEY', '');
  }

  private headers() {
    return {
      Authorization: `Bearer ${this.secretKey}`,
      'Content-Type': 'application/json',
    };
  }

  async initializeTransaction(params: {
    email: string;
    amount: number;
    currency?: string;
    callbackUrl?: string;
    metadata?: Record<string, any>;
  }): Promise<PaymentInitializeResult> {
    const res = await fetch(`${this.baseUrl}/transaction/initialize`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({
        email: params.email,
        amount: Math.round(params.amount * 100), // kobo
        currency: params.currency || 'NGN',
        callback_url: params.callbackUrl,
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
      headers: this.headers(),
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

  verifyWebhookSignature(payload: string, signature: string): boolean {
    const hash = crypto.createHmac('sha512', this.secretKey).update(payload).digest('hex');
    return hash === signature;
  }
}