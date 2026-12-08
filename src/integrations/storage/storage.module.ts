import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PlatformConfigModule } from '../../modules/platform-config/platform-config.module';
import { StorageController } from './storage.controller';
import { StorageService } from './storage.service';
import { CloudinaryAdapter } from './cloudinary.adapter';
import { CloudflareAdapter } from './cloudflare.adapter';

@Module({
  imports: [ConfigModule, PlatformConfigModule],
  controllers: [StorageController],
  providers: [StorageService, CloudinaryAdapter, CloudflareAdapter],
  exports: [StorageService],
})
export class StorageModule {}