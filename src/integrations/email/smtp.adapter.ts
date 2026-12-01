import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmailAdapter, EmailMessage } from './email-adapter.interface';

@Injectable()
export class SmtpAdapter implements EmailAdapter {
  readonly name = 'smtp';
  constructor(private config: ConfigService) {}
  async send(message: EmailMessage): Promise<{ id: string; provider: string }> {
    throw new Error('SMTP adapter not yet implemented');
  }
}