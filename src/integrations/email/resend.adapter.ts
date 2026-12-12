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
    if (!apiKey?.trim()) throw new Error('Resend API key is not configured');
    const from =
      message.from ||
      (await this.platformConfig.get('EMAIL_FROM')) ||
      this.config.get<string>('EMAIL_FROM') ||
      'Kontorol <noreply@kontorol.com>';
    const safeFrom = /@kontorol\.app(?:>|$)/i.test(from)
      ? 'Kontorol <noreply@kontorol.com>'
      : from;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      const res = await fetch(`${this.baseUrl}/emails`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          ...(message.idempotencyKey ? { 'Idempotency-Key': message.idempotencyKey } : {}),
        },
        body: JSON.stringify({
          from: safeFrom,
          to: Array.isArray(message.to) ? message.to : [message.to],
          subject: message.subject,
          html: message.html,
          text: message.text,
          reply_to: message.replyTo,
        }),
      });
      const responseText = await res.text();
      let json: any = null;
      try { json = responseText ? JSON.parse(responseText) : null } catch { json = null }
      if (!res.ok) {
        const detail = json?.message || json?.error || responseText || 'Resend send failed';
        throw new Error(`Resend ${res.status}: ${detail}`);
      }
      if (!json?.id) throw new Error('Resend returned no email id');
      return { id: json.id, provider: this.name };
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error('Resend request timed out');
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }
}