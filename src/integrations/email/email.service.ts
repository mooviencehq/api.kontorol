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
    if (adapter.name === 'smtp') {
      const host = (await this.platformConfig.get('SMTP_HOST')) || this.config.get<string>('SMTP_HOST', '');
      const user = (await this.platformConfig.get('SMTP_USER')) || this.config.get<string>('SMTP_USER', '');
      const password = (await this.platformConfig.get('SMTP_PASSWORD')) || this.config.get<string>('SMTP_PASSWORD', '');
      if (!host.trim()) return 'SMTP host is not configured';
      if (!user.trim()) return 'SMTP user is not configured';
      if (!password.trim()) return 'SMTP password is not configured';
      return null;
    }
    const apiKey =
      (await this.platformConfig.get('RESEND_API_KEY')) ||
      this.config.get<string>('RESEND_API_KEY', '');
    return apiKey.trim() ? null : 'Resend API key is not configured';
  }

  async getEffectiveSender(): Promise<string> {
    const adapter = await this.getAdapter();
    if (adapter.name === 'smtp') {
      return (
        (await this.platformConfig.get('SMTP_FROM')) ||
        (await this.platformConfig.get('EMAIL_FROM')) ||
        this.config.get<string>('SMTP_FROM') ||
        this.config.get<string>('EMAIL_FROM') ||
        (await this.platformConfig.get('SMTP_USER')) ||
        this.config.get<string>('SMTP_USER', '')
      );
    }
    const configured =
      (await this.platformConfig.get('EMAIL_FROM')) ||
      this.config.get<string>('EMAIL_FROM') ||
      'Kontorol <noreply@kontorol.com>';
    return /@kontorol\.app(?:>|$)/i.test(configured)
      ? 'Kontorol <noreply@kontorol.com>'
      : configured;
  }

  async send(message: EmailMessage) {
    const adapter = await this.getAdapter();
    return adapter.send(message);
  }
}