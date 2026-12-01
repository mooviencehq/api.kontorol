import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmailAdapter, EmailMessage } from './email-adapter.interface';

@Injectable()
export class ResendAdapter implements EmailAdapter {
  readonly name = 'resend';
  private readonly apiKey: string;
  private readonly baseUrl = 'https://api.resend.com';

  constructor(private config: ConfigService) {
    this.apiKey = this.config.get<string>('RESEND_API_KEY', '');
  }

  async send(message: EmailMessage): Promise<{ id: string; provider: string }> {
    const from = message.from || this.config.get<string>('EMAIL_FROM', 'Kontorol <no-reply@kontorol.app>');
    const res = await fetch(`${this.baseUrl}/emails`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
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