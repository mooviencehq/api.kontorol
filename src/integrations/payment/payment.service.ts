import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaystackAdapter } from './paystack.adapter';
import { MonnifyAdapter } from './monnify.adapter';
import { PaymentAdapter } from './payment-adapter.interface';

@Injectable()
export class PaymentService {
  private adapter: PaymentAdapter;

  constructor(
    private config: ConfigService,
    private paystack: PaystackAdapter,
    private monnify: MonnifyAdapter,
  ) {
    const provider = (this.config.get<string>('PAYMENT_PROVIDER') || 'paystack').toLowerCase();
    this.adapter = provider === 'monnify' ? this.monnify : this.paystack;
  }

  getAdapter(): PaymentAdapter {
    return this.adapter;
  }

  getProviderName(): string {
    return this.adapter.name;
  }

  async initializeTransaction(params: any) {
    return this.adapter.initializeTransaction(params);
  }

  async verifyTransaction(reference: string) {
    return this.adapter.verifyTransaction(reference);
  }

  verifyWebhookSignature(payload: string, signature: string) {
    return this.adapter.verifyWebhookSignature(payload, signature);
  }
}