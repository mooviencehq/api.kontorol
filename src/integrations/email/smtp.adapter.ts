import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { PlatformConfigService } from '../../modules/platform-config/platform-config.service';
import { EmailAdapter, EmailMessage } from './email-adapter.interface';

@Injectable()
export class SmtpAdapter implements EmailAdapter {
  readonly name = 'smtp';
  constructor(private config: ConfigService, private platformConfig: PlatformConfigService) {}
  async send(message: EmailMessage): Promise<{ id: string; provider: string }> {
    const host = (await this.platformConfig.get('SMTP_HOST')) || this.config.get<string>('SMTP_HOST', '');
    const port = Number((await this.platformConfig.get('SMTP_PORT')) || this.config.get<number>('SMTP_PORT', 587));
    const user = (await this.platformConfig.get('SMTP_USER')) || this.config.get<string>('SMTP_USER', '');
    const password = (await this.platformConfig.get('SMTP_PASSWORD')) || this.config.get<string>('SMTP_PASSWORD', '');
    const from =
      message.from ||
      (await this.platformConfig.get('SMTP_FROM')) ||
      (await this.platformConfig.get('EMAIL_FROM')) ||
      this.config.get<string>('SMTP_FROM') ||
      this.config.get<string>('EMAIL_FROM') ||
      user;

    if (!host || !user || !password) {
      throw new Error('SMTP host, user, and password must be configured');
    }

    const secure = port === 465;
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass: password },
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 15_000,
    });
    const result = await transporter.sendMail({
      from,
      to: Array.isArray(message.to) ? message.to.join(', ') : message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
      replyTo: message.replyTo,
    });
    if (!result.messageId) throw new Error('SMTP server accepted no message id');
    return { id: result.messageId, provider: this.name };
  }
}