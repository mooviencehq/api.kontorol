import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, UseFilters, UseInterceptors } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permissions, Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { BusinessRole } from '../../core/roles/roles.enum';
import { RequestIdInterceptor } from '../../common/interceptors/request-id.interceptor';
import { TransformInterceptor } from '../../common/guards/transform.interceptor';
import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { AiAssistantService, AssistantUser } from './ai-assistant.service';

/** Roles that can see business-wide numbers. Cashiers are deliberately excluded. */
const ANALYST_ROLES = [BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.ACCOUNTANT, BusinessRole.AUDITOR];
const ok = (message: string, data?: unknown) => ({ status: 'success', message, data });

@ApiTags('AI assistant')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
@Controller('ai')
export class AiAssistantController {
  constructor(private readonly service: AiAssistantService) {}

  @Get('status')
  @Roles(...ANALYST_ROLES)
  @Permissions('reports.view')
  @ApiOperation({ summary: 'Whether the assistant is available' })
  async status() {
    return ok('Assistant status', await this.service.status());
  }

  @Get('sessions')
  @Roles(...ANALYST_ROLES)
  @Permissions('reports.view')
  async list(@CurrentUser() user: AssistantUser) {
    return ok('Conversations', await this.service.listSessions(user));
  }

  @Post('sessions')
  @Roles(...ANALYST_ROLES)
  @Permissions('reports.view')
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() body: { title?: string }, @CurrentUser() user: AssistantUser) {
    return ok('Conversation started', await this.service.createSession(user, body?.title));
  }

  @Get('sessions/:id')
  @Roles(...ANALYST_ROLES)
  @Permissions('reports.view')
  async get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AssistantUser) {
    return ok('Conversation', await this.service.getSession(user, id));
  }

  @Patch('sessions/:id')
  @Roles(...ANALYST_ROLES)
  @Permissions('reports.view')
  async rename(@Param('id', ParseUUIDPipe) id: string, @Body() body: { title: string }, @CurrentUser() user: AssistantUser) {
    return ok('Conversation renamed', await this.service.renameSession(user, id, body?.title));
  }

  @Delete('sessions/:id')
  @Roles(...ANALYST_ROLES)
  @Permissions('reports.view')
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AssistantUser) {
    await this.service.deleteSession(user, id);
    return ok('Conversation deleted');
  }

  @Post('sessions/:id/messages')
  @Roles(...ANALYST_ROLES)
  @Permissions('reports.view')
  @ApiOperation({ summary: 'Ask the assistant a question in a conversation' })
  async send(@Param('id', ParseUUIDPipe) id: string, @Body() body: { content: string }, @CurrentUser() user: AssistantUser) {
    return ok('Answered', await this.service.sendMessage(user, id, body?.content));
  }

  @Get('memories')
  @Roles(...ANALYST_ROLES)
  @Permissions('reports.view')
  async memories(@CurrentUser() user: AssistantUser) {
    return ok('Saved facts', await this.service.listMemories(user));
  }

  @Post('memories')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('reports.view')
  @HttpCode(HttpStatus.CREATED)
  async addMemory(@Body() body: { fact: string }, @CurrentUser() user: AssistantUser) {
    return ok('Fact saved', await this.service.addMemory(user, body?.fact));
  }

  @Delete('memories/:id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('reports.view')
  async deleteMemory(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AssistantUser) {
    await this.service.deleteMemory(user, id);
    return ok('Fact removed');
  }
}
