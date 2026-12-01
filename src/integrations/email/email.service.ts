import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ResendAdapter } from './resend.adapter';
import { SmtpAdapter } from './smtp.adapter';
import { EmailAdapter, EmailMessage } from './email-adapter.interface';

@Injectable()
export class EmailService {
  private adapter: EmailAdapter;

  constructor(
    private config: ConfigService,
    private resend: ResendAdapter,
    private smtp: SmtpAdapter,
  ) {
    const provider = (this.config.get<string>('EMAIL_PROVIDER') || 'resend').toLowerCase();
    this.adapter = provider === 'smtp' ? this.smtp : this.resend;
  }

  getAdapter(): EmailAdapter {
    return this.adapter;
  }

  getProviderName(): string {
    return this.adapter.name;
  }

  async send(message: EmailMessage) {
    return this.adapter.send(message);
  }
}