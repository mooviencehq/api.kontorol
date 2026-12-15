import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';
import { PlatformConfigService } from '../../modules/platform-config/platform-config.service';
import { PaymentAdapter, PaymentInitializeResult, PaymentVerifyResult } from './payment-adapter.interface';

@Injectable()
export class MonnifyAdapter implements PaymentAdapter {
  readonly name = 'monnify';
  private cachedToken?: string;
  private tokenExpiresAt = 0;

  constructor(
    private config: ConfigService,
    private platformConfig: PlatformConfigService,
  ) {}

  /** True when the contract code and API credentials are all present. */
  async isConfigured(): Promise<boolean> {
    const [contract, apiKey, secret] = await Promise.all([
      this.setting('MONNIFY_CONTRACT_CODE'),
      this.setting('MONNIFY_API_KEY'),
      this.setting('MONNIFY_SECRET_KEY'),
    ]);
    return Boolean(contract && apiKey && secret);
  }

  async initializeTransaction(params: {
    email: string;
    amount: number;
    currency?: string;
    callbackUrl?: string;
    reference?: string;
    metadata?: Record<string, any>;
    paymentMethods?: string[];
  }): Promise<PaymentInitializeResult> {
    const contractCode = await this.setting('MONNIFY_CONTRACT_CODE');
    if (!contractCode) throw new ServiceUnavailableException('Monnify contract code is not configured');
    if (!Number.isFinite(params.amount) || params.amount <= 0) {
      throw new ServiceUnavailableException('Payment amount must be greater than zero');
    }

    const reference = params.reference || `KONT-${Date.now()}`;
    const response = await fetch(`${await this.baseUrl()}/api/v1/merchant/transactions/init-transaction`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${await this.accessToken()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: params.amount,
        customerName: String(params.metadata?.customerName || params.email.split('@')[0]),
        customerEmail: params.email,
        paymentReference: reference,
        paymentDescription: String(params.metadata?.description || 'Kontorol order payment'),
        currencyCode: params.currency || 'NGN',
        contractCode,
        redirectUrl: params.callbackUrl,
        paymentMethods: params.paymentMethods?.includes('ACCOUNT_TRANSFER') && params.paymentMethods?.length === 1
          ? ['ACCOUNT_TRANSFER']
          : params.paymentMethods?.includes('CARD') && params.paymentMethods?.length === 1
            ? ['CARD']
            : ['CARD', 'ACCOUNT_TRANSFER'],
        metadata: params.metadata,
      }),
    });
    const result = await this.readResponse(response);
    const body = result.responseBody;
    if (!body?.checkoutUrl) throw new ServiceUnavailableException('Monnify did not return a checkout URL');
    return {
      authorizationUrl: body.checkoutUrl,
      accessCode: body.transactionReference,
      reference: body.transactionReference || reference,
      provider: this.name,
    };
  }

  async verifyTransaction(reference: string): Promise<PaymentVerifyResult> {
    const response = await fetch(
      `${await this.baseUrl()}/api/v2/transactions/${encodeURIComponent(reference)}`,
      { headers: { Authorization: `Bearer ${await this.accessToken()}` } },
    );
    const result = await this.readResponse(response);
    const data = result.responseBody || {};
    const providerStatus = String(data.paymentStatus || data.status || '').toUpperCase();
    return {
      status: ['PAID', 'SUCCESS', 'SUCCESSFUL'].includes(providerStatus)
        ? 'success'
        : ['FAILED', 'EXPIRED', 'CANCELLED'].includes(providerStatus)
          ? 'failed'
          : 'pending',
      reference: data.transactionReference || data.paymentReference || reference,
      amount: Number(data.amountPaid ?? data.amount ?? 0),
      currency: data.currencyCode || 'NGN',
      provider: this.name,
      raw: data,
    };
  }

  async verifyWebhookSignature(payload: string, signature: string): Promise<boolean> {
    const secret = await this.setting('MONNIFY_SECRET_KEY');
    if (!secret || !signature) return false;
    const expected = createHmac('sha512', secret).update(payload).digest();
    let received: Buffer;
    try {
      received = Buffer.from(signature, 'hex');
    } catch {
      return false;
    }
    return expected.length === received.length && timingSafeEqual(expected, received);
  }

  private async accessToken(): Promise<string> {
    if (this.cachedToken && this.tokenExpiresAt > Date.now() + 30_000) return this.cachedToken;
    const apiKey = await this.setting('MONNIFY_API_KEY');
    const secret = await this.setting('MONNIFY_SECRET_KEY');
    if (!apiKey || !secret) throw new ServiceUnavailableException('Monnify API credentials are not configured');

    const response = await fetch(`${await this.baseUrl()}/api/v1/auth/login`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${apiKey}:${secret}`).toString('base64')}`,
        'Content-Type': 'application/json',
      },
    });
    const result = await this.readResponse(response);
    const body = result.responseBody || {};
    if (!body.accessToken) throw new ServiceUnavailableException('Monnify authentication returned no access token');
    this.cachedToken = body.accessToken;
    this.tokenExpiresAt = Date.now() + Number(body.expiresIn || 0) * 1000;
    return this.cachedToken;
  }

  private async setting(key: string): Promise<string> {
    return (await this.platformConfig.get(key)) || this.config.get<string>(key, '');
  }

  private async baseUrl(): Promise<string> {
    const configured = await this.setting('MONNIFY_BASE_URL');
    const defaultUrl = this.config.get('NODE_ENV') === 'production'
      ? 'https://api.monnify.com'
      : 'https://sandbox.monnify.com';
    return (configured || defaultUrl).replace(/\/+$/, '');
  }

  private async readResponse(response: Response): Promise<any> {
    const result: any = await response.json();
    if (!response.ok || result?.requestSuccessful === false) {
      throw new ServiceUnavailableException(result?.responseMessage || result?.message || 'Monnify request failed');
    }
    return result;
  }
}
