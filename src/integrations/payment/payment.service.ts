import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PlatformConfigService } from '../../modules/platform-config/platform-config.service';
import { PaystackAdapter } from './paystack.adapter';
import { MonnifyAdapter } from './monnify.adapter';
import { PaymentAdapter } from './payment-adapter.interface';

@Injectable()
export class PaymentService {
  constructor(
    private config: ConfigService,
    private platformConfig: PlatformConfigService,
    private paystack: PaystackAdapter,
    private monnify: MonnifyAdapter,
  ) {}

  async getAdapter(): Promise<PaymentAdapter> {
    const provider = (await this.platformConfig.get('PAYMENT_PROVIDER')) || this.config.get<string>('PAYMENT_PROVIDER') || 'paystack';
    return provider.toLowerCase() === 'monnify' ? this.monnify : this.paystack;
  }

  async getProviderName(): Promise<string> {
    return (await this.getAdapter()).name;
  }

  async initializeTransaction(params: any) {
    return (await this.getAdapter()).initializeTransaction(params);
  }

  async initializeTransactionForProvider(provider: 'paystack' | 'monnify', params: any) {
    const adapter = provider === 'monnify' ? this.monnify : this.paystack;
    return adapter.initializeTransaction(params);
  }

  async isMonnifyConfigured(): Promise<boolean> {
    return this.monnify.isConfigured().catch(() => false);
  }

  /** Verify with a specific provider, regardless of the platform default. */
  async verifyTransactionForProvider(provider: 'paystack' | 'monnify', reference: string) {
    return (provider === 'monnify' ? this.monnify : this.paystack).verifyTransaction(reference);
  }

  async verifyTransaction(reference: string) {
    return (await this.getAdapter()).verifyTransaction(reference);
  }

  async monnifyVerifyTransaction(reference: string) {
    return this.monnify.verifyTransaction(reference);
  }

  async verifyWebhookSignatureForProvider(provider: 'paystack' | 'monnify', payload: string, signature: string) {
    return (provider === 'monnify' ? this.monnify : this.paystack).verifyWebhookSignature(payload, signature);
  }

  async verifyWebhookSignature(payload: string, signature: string) {
    return (await this.getAdapter()).verifyWebhookSignature(payload, signature);
  }
}