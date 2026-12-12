import {
  Controller,
  Post,
  Body,
  Get,
  UseInterceptors,
  UseFilters,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiOkResponse, ApiCreatedResponse, ApiBody } from '@nestjs/swagger';
import { EmailService } from './email.service';
import { RequestIdInterceptor } from '../../common/interceptors/request-id.interceptor';
import { TransformInterceptor } from '../../common/guards/transform.interceptor';
import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { ValidationPipe } from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator';

@Controller('email')
@ApiTags('Email')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
export class EmailController {
  constructor(private service: EmailService) {}

  @Post('send')
  @ApiOperation({ summary: 'Send an email' })
  @ApiBody({ required: true, schema: { type: 'object', properties: { to: { type: 'string' }, subject: { type: 'string' }, html: { type: 'string' }, text: { type: 'string' } }, required: ['to', 'subject'], example: { to: 'user@example.com', subject: 'Hello', text: 'Hi there' } } })
  @ApiCreatedResponse({ description: 'Email sent' })
  @HttpCode(HttpStatus.CREATED)
  async send(@Body(ValidationPipe) body: any) {
    const result = await this.service.send(body);
    return { status: 'success', message: 'Email sent', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('provider')
  @ApiOperation({ summary: 'Get active email provider' })
  async provider() {
    const provider = await this.service.getProviderName();
    const configurationError = await this.service.getConfigurationError();
    const sender = await this.service.getEffectiveSender();
    return {
      status: 'success',
      message: 'Active email provider',
      data: { provider, configured: !configurationError, configurationError, sender },
      meta: { timestamp: new Date().toISOString() },
    };
  }

  @Get('status')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get safe email provider configuration status' })
  async status() {
    const provider = await this.service.getProviderName();
    const configurationError = await this.service.getConfigurationError();
    const sender = await this.service.getEffectiveSender();
    return {
      status: 'success',
      message: 'Email provider status retrieved',
      data: {
        provider,
        configured: !configurationError,
        configurationError,
        sender,
      },
      meta: { timestamp: new Date().toISOString() },
    };
  }
}