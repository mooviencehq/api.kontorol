export interface PaymentInitializeResult {
  authorizationUrl: string;
  accessCode?: string;
  reference: string;
  provider: string;
}

export interface PaymentVerifyResult {
  status: 'success' | 'failed' | 'pending';
  reference: string;
  amount: number; // in major units
  currency: string;
  provider: string;
  raw?: any;
}

export interface PaymentAdapter {
  readonly name: string;
  initializeTransaction(params: {
    email: string;
    amount: number; // major units
    currency?: string;
    callbackUrl?: string;
    reference?: string;
    metadata?: Record<string, any>;
    paymentMethods?: string[];
  }): Promise<PaymentInitializeResult>;

  verifyTransaction(reference: string): Promise<PaymentVerifyResult>;

  verifyWebhookSignature(payload: string, signature: string): boolean | Promise<boolean>;
}