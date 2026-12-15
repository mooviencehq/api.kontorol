import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PlatformConfigModule } from '../platform-config/platform-config.module';
import { AiAssistantController } from './ai-assistant.controller';
import { AiAssistantService } from './ai-assistant.service';
import { AiBusinessMemory, AiChatMessage, AiChatSession } from './ai.entities';

@Module({
  imports: [TypeOrmModule.forFeature([AiChatSession, AiChatMessage, AiBusinessMemory]), PlatformConfigModule],
  controllers: [AiAssistantController],
  providers: [AiAssistantService],
})
export class AiAssistantModule {}
