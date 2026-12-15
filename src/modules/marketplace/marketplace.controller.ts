import {
  Controller, Get, Post, Put, Delete, Body, Param, Query,
  UseInterceptors, UseFilters, HttpCode, HttpStatus, ParseUUIDPipe, ValidationPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiOkResponse, ApiCreatedResponse, ApiNotFoundResponse, ApiBody } from '@nestjs/swagger';
import { Roles, Permissions } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { BusinessRole } from '../../core/roles/roles.enum';
import { RequestIdInterceptor } from '../../common/interceptors/request-id.interceptor';
import { TransformInterceptor } from '../../common/guards/transform.interceptor';
import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { MarketplaceService } from './marketplace.service';
import { Public } from '../../common/decorators/public.decorator';
import { Headers, Req, RawBodyRequest } from '@nestjs/common';
import { Request } from 'express';
import {
  ConnectMarketplaceDto, SyncMarketplaceDto, MapProductsDto, MarketplaceQueryDto,
} from './marketplace.dto';

interface AuthUser { userId: string; tenantId?: string; branchId?: string; }

@ApiTags('Marketplace')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
@Controller('marketplace')
export class MarketplaceController {
  constructor(private readonly service: MarketplaceService) {}

  @Get()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR)
  @Permissions('marketplace.manage', 'marketplace.orders')
  @ApiOperation({ summary: 'List marketplace integrations' })
  @ApiOkResponse({ description: 'Paginated' })
  async list(@Query(ValidationPipe) query: MarketplaceQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.findAll(query, user.tenantId);
    return {
      status: 'success', message: 'Marketplace integrations retrieved', data: result,
      meta: { timestamp: new Date().toISOString(), pagination: { page: result.page, limit: result.limit, totalItems: result.total, totalPages: result.totalPages } },
    };
  }

  @Get(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR)
  @Permissions('marketplace.manage', 'marketplace.orders')
  @ApiOperation({ summary: 'Get a marketplace integration' })
  @ApiOkResponse({ description: 'Integration' })
  @ApiNotFoundResponse({ description: 'Not found' })
  async findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const result = await this.service.findOne(id, user.tenantId);
    return { status: 'success', message: 'Marketplace integration retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('marketplace.manage')
  @ApiOperation({ summary: 'Create/connect a marketplace integration' })
  @ApiCreatedResponse({ description: 'Created' })
  @HttpCode(HttpStatus.CREATED)
  async create(@Body(ValidationPipe) dto: ConnectMarketplaceDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.create(dto, user.tenantId, user.branchId);
    return { status: 'success', message: 'Marketplace integration created', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post('connect')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('marketplace.manage')
  @ApiOperation({ summary: 'Connect a marketplace platform' })
  @ApiCreatedResponse({ description: 'Connected' })
  @HttpCode(HttpStatus.CREATED)
  async connect(@Body(ValidationPipe) dto: ConnectMarketplaceDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.connect(dto, user.tenantId, user.branchId);
    return { status: 'success', message: 'Marketplace connected', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post(':id/sync')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('marketplace.sync')
  @ApiOperation({ summary: 'Sync marketplace data' })
  @HttpCode(HttpStatus.OK)
  async sync(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: SyncMarketplaceDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.sync(id, dto, user.tenantId);
    return { status: 'success', message: 'Marketplace synced', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post(':id/disconnect')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('marketplace.manage')
  @ApiOperation({ summary: 'Disconnect a marketplace integration' })
  @HttpCode(HttpStatus.OK)
  async disconnect(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const result = await this.service.disconnect(id, user.tenantId);
    return { status: 'success', message: 'Marketplace disconnected', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post(':id/map-products')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('marketplace.markup')
  @ApiOperation({ summary: 'Map products to marketplace' })
  @HttpCode(HttpStatus.OK)
  async mapProducts(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: MapProductsDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.mapProducts(id, dto, user.tenantId);
    return { status: 'success', message: 'Products mapped', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get(':id/orders')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR)
  @Permissions('marketplace.orders')
  @ApiOperation({ summary: 'List marketplace orders' })
  @ApiOkResponse({ description: 'Orders' })
  async orders(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const result = await this.service.listOrders(id, user.tenantId);
    return { status: 'success', message: 'Marketplace orders retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post(':id/rotate-webhook-secret')
  @Roles(BusinessRole.BUSINESS_OWNER)
  @ApiOperation({ summary: 'Issue a new webhook signing secret (shown once)' })
  @HttpCode(HttpStatus.OK)
  async rotate(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const result = await this.service.rotateWebhookSecret(id, user.tenantId);
    return { status: 'success', message: 'Webhook secret rotated', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  /**
   * Inbound orders from the marketplace. Public, but every request must carry
   * an HMAC-SHA256 signature of the raw body made with the integration's
   * webhook secret (header X-Kontorol-Signature or X-Chowdeck-Signature).
   */
  @Post('webhooks/:id')
  @Public()
  @ApiOperation({ summary: 'Marketplace order webhook (signed)' })
  @HttpCode(HttpStatus.OK)
  async webhook(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: any,
    @Headers() headers: Record<string, string | undefined>,
    @Req() request: RawBodyRequest<Request>,
  ) {
    const raw = request.rawBody?.toString('utf8') || JSON.stringify(body);
    const signature = headers['x-kontorol-signature'] || headers['x-chowdeck-signature'] || headers['x-signature'];
    const result = await this.service.handleWebhook(id, raw, signature, body);
    return { status: 'success', message: 'Webhook processed', data: result };
  }

  @Put(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('marketplace.manage')
  @ApiOperation({ summary: 'Update a marketplace integration' })
  @ApiBody({ schema: { type: 'object', properties: { markupPercent: { type: 'number' }, autoSync: { type: 'boolean' } }, example: { markupPercent: 10, autoSync: true } }, required: false })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: any, @CurrentUser() user: AuthUser) {
    const result = await this.service.update(id, dto, user.tenantId);
    return { status: 'success', message: 'Marketplace integration updated', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Delete(':id')
  @Roles(BusinessRole.BUSINESS_OWNER)
  @Permissions('marketplace.manage')
  @ApiOperation({ summary: 'Delete a marketplace integration' })
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.service.remove(id, user.tenantId);
    return { status: 'success', message: 'Marketplace integration deleted', meta: { timestamp: new Date().toISOString() } };
  }
}
