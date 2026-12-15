import {
  Controller, Get, Post, Put, Delete, Body, Param, Query,
  UseInterceptors, UseFilters, HttpCode, HttpStatus, ParseUUIDPipe, ValidationPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiOkResponse, ApiCreatedResponse, ApiNotFoundResponse, ApiBody } from '@nestjs/swagger';
import { Roles, Permissions } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { BusinessRole } from '../../core/roles/roles.enum';
import { RequestIdInterceptor } from '../../common/interceptors/request-id.interceptor';
import { TransformInterceptor } from '../../common/guards/transform.interceptor';
import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { OnlineStoreService } from './online-store.service';
import {
  OnlineStoreConfigDto, PublishProductDto, UnpublishProductDto, DeliveryZonesDto, OnlineProductsQueryDto, PublicStoreOrderDto,
} from './online-store.dto';

interface AuthUser { userId: string; tenantId?: string; branchId?: string; }

@ApiTags('Online store')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
@Controller('online-store')
export class OnlineStoreController {
  constructor(private readonly service: OnlineStoreService) {}

  @Post()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('onlineStore.manage')
  @ApiOperation({ summary: 'Create an online store record' })
  @ApiCreatedResponse({ description: 'Created' })
  @HttpCode(HttpStatus.CREATED)
  async create(@Body(ValidationPipe) dto: OnlineStoreConfigDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.updateConfig(dto, user.tenantId, user.branchId);
    return { status: 'success', message: 'Online store saved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR)
  @Permissions('onlineStore.manage')
  @ApiOperation({ summary: 'List online products' })
  @ApiOkResponse({ description: 'Paginated' })
  async list(@Query(ValidationPipe) query: OnlineProductsQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.listOnlineProducts(query, user.tenantId);
    return {
      status: 'success', message: 'Online products retrieved', data: result,
      meta: { timestamp: new Date().toISOString(), pagination: { page: result.page, limit: result.limit, totalItems: result.total, totalPages: result.totalPages } },
    };
  }

  @Get('config')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('onlineStore.manage')
  @ApiOperation({ summary: 'Get online store config' })
  @ApiOkResponse({ description: 'Config' })
  async getConfig(@CurrentUser() user: AuthUser) {
    const result = await this.service.getConfig(user.tenantId, user.branchId);
    return { status: 'success', message: 'Config retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Put('config')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('onlineStore.manage')
  @ApiOperation({ summary: 'Update online store config' })
  async updateConfig(@Body(ValidationPipe) dto: OnlineStoreConfigDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.updateConfig(dto, user.tenantId, user.branchId);
    return { status: 'success', message: 'Config updated', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('products')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('onlineStore.manage')
  @ApiOperation({ summary: 'List online products' })
  @ApiOkResponse({ description: 'Paginated' })
  async products(@Query(ValidationPipe) query: OnlineProductsQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.listOnlineProducts(query, user.tenantId);
    return {
      status: 'success', message: 'Online products retrieved', data: result,
      meta: { timestamp: new Date().toISOString(), pagination: { page: result.page, limit: result.limit, totalItems: result.total, totalPages: result.totalPages } },
    };
  }

  @Post('products/publish')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('onlineStore.visibility')
  @ApiOperation({ summary: 'Publish a product to the online store' })
  @HttpCode(HttpStatus.OK)
  async publish(@Body(ValidationPipe) dto: PublishProductDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.publish(dto, user.tenantId, user.branchId);
    return { status: 'success', message: 'Product published', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post('products/unpublish')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('onlineStore.visibility')
  @ApiOperation({ summary: 'Unpublish a product from the online store' })
  @HttpCode(HttpStatus.OK)
  async unpublish(@Body(ValidationPipe) dto: UnpublishProductDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.unpublish(dto, user.tenantId);
    return { status: 'success', message: 'Product unpublished', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post('delivery-zones')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('onlineStore.deliveryZones')
  @ApiOperation({ summary: 'Set delivery zones' })
  @HttpCode(HttpStatus.OK)
  async deliveryZones(@Body(ValidationPipe) dto: DeliveryZonesDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.setDeliveryZones(dto, user.tenantId, user.branchId);
    return { status: 'success', message: 'Delivery zones updated', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('domain')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @ApiOperation({ summary: 'Store subdomain and custom domain status with DNS records to add' })
  async domain(@CurrentUser() user: AuthUser) {
    const config = await this.service.getConfig(user.tenantId);
    return { status: 'success', message: 'Domain status', data: await this.service.domainStatus(config) };
  }

  @Put('domain')
  @Roles(BusinessRole.BUSINESS_OWNER)
  @ApiOperation({ summary: 'Connect (or remove, with an empty value) a custom domain' })
  async setDomain(@Body() body: { domain?: string }, @CurrentUser() user: AuthUser) {
    const data = await this.service.setCustomDomain(body?.domain || '', user.tenantId);
    return { status: 'success', message: data.domain ? 'Add the DNS records, then verify' : 'Custom domain removed', data };
  }

  @Post('domain/verify')
  @Roles(BusinessRole.BUSINESS_OWNER)
  @ApiOperation({ summary: 'Check DNS and verify the custom domain' })
  @HttpCode(HttpStatus.OK)
  async verifyDomain(@CurrentUser() user: AuthUser) {
    const data = await this.service.verifyCustomDomain(user.tenantId);
    return { status: 'success', message: data.message, data };
  }

  @Get(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('onlineStore.manage')
  @ApiOperation({ summary: 'Get an online product' })
  @ApiOkResponse({ description: 'Online product' })
  @ApiNotFoundResponse({ description: 'Not found' })
  async findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const result = await this.service.findOne(id, user.tenantId);
    return { status: 'success', message: 'Online product retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Put(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('onlineStore.manage')
  @ApiOperation({ summary: 'Update an online product' })
  @ApiBody({ schema: { type: 'object', properties: { sellingPrice: { type: 'number' }, isOnlineVisible: { type: 'boolean' }, isOnlinePurchasable: { type: 'boolean' } }, example: { sellingPrice: 199.99, isOnlineVisible: true, isOnlinePurchasable: true } }, required: false })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: any, @CurrentUser() user: AuthUser) {
    const result = await this.service.update(id, dto, user.tenantId);
    return { status: 'success', message: 'Online product updated', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Delete(':id')
  @Roles(BusinessRole.BUSINESS_OWNER)
  @Permissions('onlineStore.manage')
  @ApiOperation({ summary: 'Delete an online product' })
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.service.remove(id, user.tenantId);
  }

  // ─── Public storefront endpoints ─────────────────────────────────────

  @Get('public/:tenantSlug')
  @Public()
  @HttpCode(HttpStatus.OK)
  async publicProducts(@Param('tenantSlug') tenantSlug: string, @Query(ValidationPipe) query: OnlineProductsQueryDto) {
    const result = await this.service.listPublicProducts(tenantSlug, query || {});
    return { status: 'success', message: 'Online products retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('public/:tenantSlug/config')
  @Public()
  @HttpCode(HttpStatus.OK)
  async publicConfig(@Param('tenantSlug') tenantSlug: string) {
    const result = await this.service.getPublicConfig(tenantSlug);
    return { status: 'success', message: 'Store config retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post('public/:tenantSlug/orders')
  @Public()
  @HttpCode(HttpStatus.CREATED)
  async publicOrder(@Param('tenantSlug') tenantSlug: string, @Body(ValidationPipe) dto: PublicStoreOrderDto) {
    const result = await this.service.createPublicOrder(tenantSlug, dto);
    return { status: 'success', message: 'Order received', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('public/:tenantSlug/orders/:id')
  @Public()
  async publicOrderStatus(
    @Param('tenantSlug') tenantSlug: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const result = await this.service.getPublicOrderStatus(tenantSlug, id);
    return { status: 'success', message: 'Order status', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post('public/:tenantSlug/orders/:id/verify-payment')
  @Public()
  @HttpCode(HttpStatus.OK)
  async verifyPublicOrderPayment(
    @Param('tenantSlug') tenantSlug: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const result = await this.service.verifyPublicOrderPayment(tenantSlug, id);
    return { status: 'success', message: 'Payment status retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }
}
