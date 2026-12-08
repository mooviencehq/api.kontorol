import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  Headers,
  HttpCode,
  HttpStatus,
  UseInterceptors,
  UseFilters,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiOkResponse, ApiCreatedResponse, ApiBody } from '@nestjs/swagger';
import { PaymentService } from './payment.service';
import { RequestIdInterceptor } from '../../common/interceptors/request-id.interceptor';
import { TransformInterceptor } from '../../common/guards/transform.interceptor';
import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { ValidationPipe } from '@nestjs/common';

@Controller('payments')
@ApiTags('Payments')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
export class PaymentController {
  constructor(private service: PaymentService) {}

  @Post('initialize')
  @ApiOperation({ summary: 'Initialize a payment transaction' })
  @ApiBody({ required: true, schema: { type: 'object', properties: { amount: { type: 'number' }, currency: { type: 'string' }, email: { type: 'string' }, reference: { type: 'string' } }, required: ['amount', 'email'], example: { amount: 5000, currency: 'NGN', email: 'user@example.com' } } })
  @ApiCreatedResponse({ description: 'Payment initialized' })
  @HttpCode(HttpStatus.CREATED)
  async initialize(@Body(ValidationPipe) body: any) {
    const result = await this.service.initializeTransaction(body);
    return { status: 'success', message: 'Payment initialized', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('verify/:reference')
  @ApiOperation({ summary: 'Verify a payment transaction' })
  @ApiOkResponse({ description: 'Payment verification result' })
  async verify(@Param('reference') reference: string) {
    const result = await this.service.verifyTransaction(reference);
    return { status: 'success', message: 'Payment verified', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post('webhook')
  @ApiOperation({ summary: 'Payment provider webhook' })
  @ApiBody({ required: false, schema: { type: 'object', additionalProperties: true, example: { event: 'charge.success', data: { reference: 'abc123' } } } })
  @HttpCode(HttpStatus.OK)
  async webhook(@Body() body: any, @Headers('x-paystack-signature') signature?: string) {
    const raw = JSON.stringify(body);
    const valid = await this.service.verifyWebhookSignature(raw, signature || '');
    const provider = await this.service.getProviderName();
    return { status: 'success', message: 'Webhook received', data: { valid, provider }, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('provider')
  @ApiOperation({ summary: 'Get active payment provider' })
  async provider() {
    const provider = await this.service.getProviderName();
    return { status: 'success', message: 'Active payment provider', data: { provider }, meta: { timestamp: new Date().toISOString() } };
  }
}