import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { StorageController } from './storage.controller';
import { StorageService } from './storage.service';
import { CloudinaryAdapter } from './cloudinary.adapter';
import { CloudflareAdapter } from './cloudflare.adapter';

@Module({
  imports: [ConfigModule],
  controllers: [StorageController],
  providers: [StorageService, CloudinaryAdapter, CloudflareAdapter],
  exports: [StorageService],
})
export class StorageModule {}