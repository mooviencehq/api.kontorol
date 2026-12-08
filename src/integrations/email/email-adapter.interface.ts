export interface EmailMessage {
  to: string | string[];
  subject: string;
  html?: string;
  text?: string;
  from?: string;
  replyTo?: string;
  idempotencyKey?: string;
}

export interface EmailAdapter {
  readonly name: string;
  send(message: EmailMessage): Promise<{ id: string; provider: string }>;
}