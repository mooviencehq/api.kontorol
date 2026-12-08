import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PlatformConfigModule } from '../../modules/platform-config/platform-config.module';
import { EmailController } from './email.controller';
import { EmailService } from './email.service';
import { ResendAdapter } from './resend.adapter';
import { SmtpAdapter } from './smtp.adapter';

@Module({
  imports: [ConfigModule, PlatformConfigModule],
  controllers: [EmailController],
  providers: [EmailService, ResendAdapter, SmtpAdapter],
  exports: [EmailService],
})
export class EmailModule {}