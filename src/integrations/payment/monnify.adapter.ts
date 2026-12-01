import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentAdapter, PaymentInitializeResult, PaymentVerifyResult } from './payment-adapter.interface';

@Injectable()
export class MonnifyAdapter implements PaymentAdapter {
  readonly name = 'monnify';
  constructor(private config: ConfigService) {}

  async initializeTransaction(params: any): Promise<PaymentInitializeResult> {
    throw new Error('Monnify adapter not yet implemented');
  }
  async verifyTransaction(reference: string): Promise<PaymentVerifyResult> {
    throw new Error('Monnify adapter not yet implemented');
  }
  verifyWebhookSignature(payload: string, signature: string): boolean {
    return false;
  }
}