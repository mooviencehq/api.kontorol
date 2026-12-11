import {
  Controller, Get, Post, Put, Delete, Body, Param, Query, ForbiddenException,
  UseInterceptors, UseFilters, HttpCode, HttpStatus, ParseUUIDPipe, ValidationPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiOkResponse, ApiCreatedResponse, ApiNotFoundResponse, ApiBody } from '@nestjs/swagger';
import { Roles, Permissions } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { BusinessRole } from '../../core/roles/roles.enum';
import { RequestIdInterceptor } from '../../common/interceptors/request-id.interceptor';
import { TransformInterceptor } from '../../common/guards/transform.interceptor';
import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { OrdersService } from './orders.service';
import {
  CreateOrdersDto, UpdateOrdersDto, UpdateOrderStatusDto,
  CancelOrderDto, OrdersQueryDto, PosOrderCheckoutDto,
} from './orders.dto';

interface AuthUser {
  userId: string;
  tenantId?: string;
  branchId?: string;
}

@ApiTags('Orders')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
@Controller('orders')
export class OrdersController {
  constructor(private readonly service: OrdersService) {}

  @Post()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER, BusinessRole.SALES_REPRESENTATIVE)
  @Permissions('orders.create')
  @ApiOperation({ summary: 'Create an order' })
  @ApiCreatedResponse({ description: 'Created' })
  @HttpCode(HttpStatus.CREATED)
  async create(@Body(ValidationPipe) dto: CreateOrdersDto, @CurrentUser() user: AuthUser) {
    if (user.branchId && dto.branchId && user.branchId !== dto.branchId) {
      throw new ForbiddenException('You cannot create an order for another outlet');
    }
    const result = await this.service.create(dto, user.tenantId, user.branchId || dto.branchId, user.userId);
    return { status: 'success', message: 'Order created', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER, BusinessRole.AUDITOR, BusinessRole.SALES_REPRESENTATIVE)
  @Permissions('orders.view')
  @ApiOperation({ summary: 'List orders' })
  @ApiOkResponse({ description: 'Paginated orders' })
  async list(@Query(ValidationPipe) query: OrdersQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.findAll(query, user.tenantId);
    return {
      status: 'success', message: 'Orders retrieved', data: result,
      meta: { timestamp: new Date().toISOString(), pagination: { page: result.page, limit: result.limit, totalItems: result.total, totalPages: result.totalPages } },
    };
  }

  @Get('pos-eligible')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER)
  @Permissions('orders.view')
  @ApiOperation({ summary: 'List unpaid orders eligible for POS checkout at an outlet' })
  async listPosEligible(@Query('branchId') branchId: string, @CurrentUser() user: AuthUser) {
    const result = await this.service.findPosEligible(branchId, user.branchId, user.tenantId);
    return { status: 'success', message: 'Eligible POS orders retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post(':id/checkout')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER)
  @Permissions('pos.sales')
  @ApiOperation({ summary: 'Check out an unpaid order through POS' })
  @HttpCode(HttpStatus.OK)
  async checkout(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('branchId') branchId: string,
    @Body(ValidationPipe) dto: PosOrderCheckoutDto,
    @CurrentUser() user: AuthUser,
  ) {
    if (user.branchId && branchId && user.branchId !== branchId) {
      throw new ForbiddenException('You cannot check out an order for another outlet');
    }
    const result = await this.service.checkoutPosOrder(
      id,
      dto,
      user.tenantId,
      user.branchId || branchId,
      user.userId,
    );
    return { status: 'success', message: 'Order checked out', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Put(':id/status')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('orders.edit')
  @ApiOperation({ summary: 'Transition order status' })
  async updateStatus(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: UpdateOrderStatusDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.updateStatus(id, dto, user.tenantId, user.userId);
    return { status: 'success', message: 'Order status updated', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get(':id/status-notifications')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER, BusinessRole.AUDITOR, BusinessRole.SALES_REPRESENTATIVE)
  @Permissions('orders.view')
  @ApiOperation({ summary: 'View delivery status and errors for order status emails' })
  async statusNotifications(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const result = await this.service.listStatusNotifications(id, user.tenantId);
    return { status: 'success', message: 'Order status notifications retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post(':id/status-notifications/:status/retry')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('orders.edit')
  @ApiOperation({ summary: 'Retry a failed order status email' })
  @HttpCode(HttpStatus.OK)
  async retryStatusNotification(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('status') status: string,
    @CurrentUser() user: AuthUser,
  ) {
    const result = await this.service.retryStatusNotification(id, status, user.tenantId);
    return { status: 'success', message: 'Order status notification retry processed', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post(':id/cancel')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('orders.cancel')
  @ApiOperation({ summary: 'Cancel an order (restocks fulfilled orders)' })
  @HttpCode(HttpStatus.OK)
  async cancel(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: CancelOrderDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.cancel(id, dto, user.tenantId, user.userId);
    return { status: 'success', message: 'Order cancelled', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post(':id/refund')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('orders.refund')
  @ApiOperation({ summary: 'Refund an order (restocks fulfilled orders)' })
  @HttpCode(HttpStatus.OK)
  async refund(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: CancelOrderDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.refund(id, dto, user.tenantId, user.userId);
    return { status: 'success', message: 'Order refunded', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post(':id/mark-ready')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.SALES_REPRESENTATIVE)
  @Permissions('orders.markReady')
  @ApiOperation({ summary: 'Mark order ready' })
  @ApiBody({ schema: { type: 'object', properties: { notes: { type: 'string' } }, example: { notes: 'Ready for pickup' } }, required: false })
  @HttpCode(HttpStatus.OK)
  async markReady(@Param('id', ParseUUIDPipe) id: string, @Body() dto: any, @CurrentUser() user: AuthUser) {
    const result = await this.service.markReady(id, dto, user.tenantId);
    return { status: 'success', message: 'Order marked ready', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post(':id/mark-fulfilled')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.SALES_REPRESENTATIVE)
  @Permissions('orders.markFulfilled')
  @ApiOperation({ summary: 'Mark order fulfilled (deducts stock)' })
  @ApiBody({ schema: { type: 'object', properties: { notes: { type: 'string' } }, example: { notes: 'Fulfilled' } }, required: false })
  @HttpCode(HttpStatus.OK)
  async markFulfilled(@Param('id', ParseUUIDPipe) id: string, @Body() dto: any, @CurrentUser() user: AuthUser) {
    const result = await this.service.markFulfilled(id, dto, user.tenantId, user.userId);
    return { status: 'success', message: 'Order fulfilled', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post(':id/print-receipt')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER)
  @Permissions('orders.printReceipt')
  @ApiOperation({ summary: 'Generate the printable receipt payload' })
  @HttpCode(HttpStatus.OK)
  async printReceipt(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const result = await this.service.printReceipt(id, user.tenantId, user.userId);
    return { status: 'success', message: 'Receipt generated', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER, BusinessRole.AUDITOR, BusinessRole.SALES_REPRESENTATIVE)
  @Permissions('orders.view')
  @ApiOperation({ summary: 'Get an order with its items' })
  @ApiOkResponse({ description: 'Order' })
  @ApiNotFoundResponse({ description: 'Not found' })
  async findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const result = await this.service.findOne(id, user.tenantId);
    return { status: 'success', message: 'Order retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Put(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('orders.edit')
  @ApiOperation({ summary: 'Update an order' })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: UpdateOrdersDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.update(id, dto, user.tenantId);
    return { status: 'success', message: 'Order updated', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Delete(':id')
  @Roles(BusinessRole.BUSINESS_OWNER)
  @Permissions('orders.edit')
  @ApiOperation({ summary: 'Delete an order' })
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.service.remove(id, user.tenantId);
    return { status: 'success', message: 'Order deleted', meta: { timestamp: new Date().toISOString() } };
  }
}
