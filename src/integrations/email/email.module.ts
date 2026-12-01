import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EmailController } from './email.controller';
import { EmailService } from './email.service';
import { ResendAdapter } from './resend.adapter';
import { SmtpAdapter } from './smtp.adapter';

@Module({
  imports: [ConfigModule],
  controllers: [EmailController],
  providers: [EmailService, ResendAdapter, SmtpAdapter],
  exports: [EmailService],
})
export class EmailModule {}