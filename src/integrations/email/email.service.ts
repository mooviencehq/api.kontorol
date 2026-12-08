import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PlatformConfigService } from '../../modules/platform-config/platform-config.service';
import { ResendAdapter } from './resend.adapter';
import { SmtpAdapter } from './smtp.adapter';
import { EmailAdapter, EmailMessage } from './email-adapter.interface';

@Injectable()
export class EmailService {
  constructor(
    private config: ConfigService,
    private platformConfig: PlatformConfigService,
    private resend: ResendAdapter,
    private smtp: SmtpAdapter,
  ) {}

  async getAdapter(): Promise<EmailAdapter> {
    const provider = (await this.platformConfig.get('EMAIL_PROVIDER')) || this.config.get<string>('EMAIL_PROVIDER') || 'resend';
    return provider.toLowerCase() === 'smtp' ? this.smtp : this.resend;
  }

  async getProviderName(): Promise<string> {
    return (await this.getAdapter()).name;
  }

  async getConfigurationError(): Promise<string | null> {
    const adapter = await this.getAdapter();
    if (adapter.name === 'smtp') return 'SMTP email delivery is not implemented';
    const apiKey =
      (await this.platformConfig.get('RESEND_API_KEY')) ||
      this.config.get<string>('RESEND_API_KEY', '');
    return apiKey.trim() ? null : 'Resend API key is not configured';
  }

  async send(message: EmailMessage) {
    const adapter = await this.getAdapter();
    return adapter.send(message);
  }
}