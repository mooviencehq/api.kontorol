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
  Req,
  RawBodyRequest,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiOkResponse, ApiCreatedResponse, ApiBody } from '@nestjs/swagger';
import { PaymentService } from './payment.service';
import { EventBus } from '@nestjs/cqrs';
import { PaymentSucceededEvent } from '../../common/events/payment.events';
import { Roles } from '../../common/decorators/roles.decorator';
import { BusinessRole } from '../../core/roles/roles.enum';
import { Public } from '../../common/decorators/public.decorator';
import { OrdersService } from '../../modules/orders/orders.service';
import { Request } from 'express';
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
  constructor(
    private service: PaymentService,
    private ordersService: OrdersService,
    private eventBus: EventBus,
  ) {}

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
  @Public()
  @ApiOperation({ summary: 'Payment provider webhook' })
  @ApiBody({ required: false, schema: { type: 'object', additionalProperties: true, example: { event: 'charge.success', data: { reference: 'abc123' } } } })
  @HttpCode(HttpStatus.OK)
  async webhook(
    @Body() body: any,
    @Headers() headers: Record<string, string | undefined>,
    @Req() request: RawBodyRequest<Request>,
  ) {
    const raw = request.rawBody?.toString('utf8') || JSON.stringify(body);
    // The signature header tells us which provider sent the event, so a store
    // on Monnify works even when the platform default is Paystack.
    const provider: 'paystack' | 'monnify' = headers['monnify-signature'] ? 'monnify' : 'paystack';
    const signature = headers['x-paystack-signature'] || headers['monnify-signature'] || '';
    const valid = await this.service.verifyWebhookSignatureForProvider(provider, raw, signature);
    if (!valid) throw new UnauthorizedException('Invalid payment webhook signature');
    const reference = provider === 'monnify'
      ? body?.eventData?.paymentReference || body?.eventData?.transactionReference
      : body?.data?.reference;
    if (typeof reference !== 'string' || !reference) {
      throw new BadRequestException('Payment webhook is missing a transaction reference');
    }

    // Never trust the webhook body for amounts: re-verify with the provider.
    const payment = await this.service.verifyTransactionForProvider(provider, reference);
    if (payment.status !== 'success') {
      return this.ok('Payment is not complete', { provider, reference, paymentStatus: payment.status });
    }
    this.eventBus.publish(new PaymentSucceededEvent(
      payment.reference, Number(payment.amount), String(payment.currency || 'NGN'), provider,
      payment.raw?.metadata || body?.eventData?.metaData || {},
    ));

    const { order, applied } = await this.ordersService.confirmGatewayPayment({
      reference: payment.reference, amount: Number(payment.amount), currency: String(payment.currency || 'NGN'), provider,
    });
    if (!order) return this.ok('Payment verified', { provider, reference: payment.reference, orderUpdated: false });
    return this.ok('Payment verified and order updated', {
      provider, reference: payment.reference, paymentStatus: 'paid', orderId: order.id, orderUpdated: applied,
    });
  }

  private ok(message: string, data: any) {
    return { status: 'success', message, data, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('provider')
  @ApiOperation({ summary: 'Get active payment provider' })
  async provider() {
    const provider = await this.service.getProviderName();
    return { status: 'success', message: 'Active payment provider', data: { provider }, meta: { timestamp: new Date().toISOString() } };
  }
}