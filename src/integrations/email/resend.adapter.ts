import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PlatformConfigService } from '../../modules/platform-config/platform-config.service';
import { EmailAdapter, EmailMessage } from './email-adapter.interface';

@Injectable()
export class ResendAdapter implements EmailAdapter {
  readonly name = 'resend';
  private readonly baseUrl = 'https://api.resend.com';

  constructor(private config: ConfigService, private platformConfig: PlatformConfigService) {}

  private async apiKey() {
    return (await this.platformConfig.get('RESEND_API_KEY')) || this.config.get<string>('RESEND_API_KEY', '');
  }

  async send(message: EmailMessage): Promise<{ id: string; provider: string }> {
    const apiKey = await this.apiKey();
    const from = message.from || (await this.platformConfig.get('EMAIL_FROM')) || this.config.get<string>('EMAIL_FROM', 'Kontorol <no-reply@kontorol.app>');
    const res = await fetch(`${this.baseUrl}/emails`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        ...(message.idempotencyKey ? { 'Idempotency-Key': message.idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from,
        to: Array.isArray(message.to) ? message.to : [message.to],
        subject: message.subject,
        html: message.html,
        text: message.text,
        reply_to: message.replyTo,
      }),
    });
    const json: any = await res.json();
    if (!res.ok) throw new Error(json?.message || 'Resend send failed');
    return { id: json.id, provider: this.name };
  }
}