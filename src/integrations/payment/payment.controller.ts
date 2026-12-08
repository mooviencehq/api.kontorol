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
    const signature = headers['x-paystack-signature'] || headers['monnify-signature'];
    const valid = await this.service.verifyWebhookSignature(raw, signature || '');
    if (!valid) throw new UnauthorizedException('Invalid payment webhook signature');
    const provider = await this.service.getProviderName();
    const reference = provider === 'monnify'
      ? body?.eventData?.transactionReference || body?.eventData?.paymentReference
      : body?.data?.reference;
    if (typeof reference !== 'string' || !reference) {
      throw new BadRequestException('Payment webhook is missing a transaction reference');
    }

    const payment = await this.service.verifyTransaction(reference);
    const order = await this.ordersService.findByPaymentReference(payment.reference);
    if (!order) {
      return {
        status: 'success',
        message: 'Payment verified; no linked order was found',
        data: { provider, reference: payment.reference, orderUpdated: false },
        meta: { timestamp: new Date().toISOString() },
      };
    }
    if (payment.status !== 'success') {
      return {
        status: 'success',
        message: 'Payment is not complete',
        data: { provider, reference: payment.reference, paymentStatus: payment.status, orderUpdated: false },
        meta: { timestamp: new Date().toISOString() },
      };
    }
    if (payment.reference !== order.paymentReference ||
        Number(payment.amount).toFixed(2) !== Number(order.total).toFixed(2) ||
        String(payment.currency).toUpperCase() !== String(order.currency || 'NGN').toUpperCase()) {
      throw new BadRequestException('Verified payment does not match the linked order');
    }
    if (order.paymentStatus !== 'paid') {
      await this.ordersService.update(order.id, { paymentStatus: 'paid' }, order.tenantId);
    }
    return {
      status: 'success',
      message: 'Payment verified and order updated',
      data: { provider, reference: payment.reference, paymentStatus: 'paid', orderId: order.id },
      meta: { timestamp: new Date().toISOString() },
    };
  }

  @Get('provider')
  @ApiOperation({ summary: 'Get active payment provider' })
  async provider() {
    const provider = await this.service.getProviderName();
    return { status: 'success', message: 'Active payment provider', data: { provider }, meta: { timestamp: new Date().toISOString() } };
  }
}