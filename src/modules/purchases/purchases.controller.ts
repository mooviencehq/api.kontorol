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
import { PurchasesService } from './purchases.service';
import {
  CreatePurchasesDto, UpdatePurchasesDto, ReceivePurchaseDto, PurchasesQueryDto,
} from './purchases.dto';

interface AuthUser { userId: string; tenantId?: string; branchId?: string; }

@ApiTags('Purchasing')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
@Controller('purchases')
export class PurchasesController {
  constructor(private readonly service: PurchasesService) {}

  @Post()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.PROCUREMENT_OFFICER)
  @Permissions('purchases.create')
  @ApiOperation({ summary: 'Create a purchase order' })
  @ApiCreatedResponse({ description: 'Created' })
  @HttpCode(HttpStatus.CREATED)
  async create(@Body(ValidationPipe) dto: CreatePurchasesDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.create(dto, user.tenantId, user.branchId, user.userId);
    return { status: 'success', message: 'Purchase order created', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.PROCUREMENT_OFFICER, BusinessRole.INVENTORY_OFFICER, BusinessRole.AUDITOR)
  @Permissions('purchases.view', 'purchases.history')
  @ApiOperation({ summary: 'List purchase orders' })
  @ApiOkResponse({ description: 'Paginated purchase orders' })
  async list(@Query(ValidationPipe) query: PurchasesQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.findAll(query, user.tenantId);
    return {
      status: 'success', message: 'Purchase orders retrieved', data: result,
      meta: { timestamp: new Date().toISOString(), pagination: { page: result.page, limit: result.limit, totalItems: result.total, totalPages: result.totalPages } },
    };
  }

  @Post(':id/approve')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.PROCUREMENT_OFFICER)
  @Permissions('purchases.approve')
  @ApiOperation({ summary: 'Approve a purchase order' })
  @ApiBody({ schema: { type: 'object', properties: { notes: { type: 'string' } }, example: { notes: 'Approved' } }, required: false })
  @HttpCode(HttpStatus.OK)
  async approve(@Param('id', ParseUUIDPipe) id: string, @Body() dto: any, @CurrentUser() user: AuthUser) {
    const result = await this.service.approve(id, dto, user.tenantId);
    return { status: 'success', message: 'Purchase order approved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post(':id/receive')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.PROCUREMENT_OFFICER, BusinessRole.INVENTORY_OFFICER)
  @Permissions('purchases.receive')
  @ApiOperation({ summary: 'Receive goods (moves stock and updates supplier balance)' })
  @HttpCode(HttpStatus.OK)
  async receive(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: ReceivePurchaseDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.receive(id, dto, user.tenantId, user.userId);
    return { status: 'success', message: 'Goods received', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post(':id/cancel')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.PROCUREMENT_OFFICER)
  @Permissions('purchases.edit')
  @ApiOperation({ summary: 'Cancel a purchase order' })
  @ApiBody({ schema: { type: 'object', properties: { reason: { type: 'string' } }, example: { reason: 'Supplier delay' } }, required: false })
  @HttpCode(HttpStatus.OK)
  async cancel(@Param('id', ParseUUIDPipe) id: string, @Body() dto: any, @CurrentUser() user: AuthUser) {
    const result = await this.service.cancel(id, dto, user.tenantId);
    return { status: 'success', message: 'Purchase order cancelled', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post(':id/return')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.PROCUREMENT_OFFICER)
  @Permissions('purchases.return')
  @ApiOperation({ summary: 'Return received goods' })
  @ApiBody({ schema: { type: 'object', properties: { notes: { type: 'string' } }, example: { notes: 'Damaged goods' } }, required: false })
  @HttpCode(HttpStatus.OK)
  async returnGoods(@Param('id', ParseUUIDPipe) id: string, @Body() dto: any, @CurrentUser() user: AuthUser) {
    const result = await this.service.returnGoods(id, dto, user.tenantId, user.userId);
    return { status: 'success', message: 'Goods returned', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.PROCUREMENT_OFFICER, BusinessRole.INVENTORY_OFFICER, BusinessRole.AUDITOR)
  @Permissions('purchases.view')
  @ApiOperation({ summary: 'Get a purchase order with items' })
  @ApiOkResponse({ description: 'Purchase order' })
  @ApiNotFoundResponse({ description: 'Not found' })
  async findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const result = await this.service.findOne(id, user.tenantId);
    return { status: 'success', message: 'Purchase order retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Put(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.PROCUREMENT_OFFICER)
  @Permissions('purchases.edit')
  @ApiOperation({ summary: 'Update a purchase order' })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: UpdatePurchasesDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.update(id, dto, user.tenantId);
    return { status: 'success', message: 'Purchase order updated', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Delete(':id')
  @Roles(BusinessRole.BUSINESS_OWNER)
  @Permissions('purchases.edit')
  @ApiOperation({ summary: 'Delete a purchase order' })
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.service.remove(id, user.tenantId);
    return { status: 'success', message: 'Purchase order deleted', meta: { timestamp: new Date().toISOString() } };
  }
}
