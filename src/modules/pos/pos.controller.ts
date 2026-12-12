import {
  Controller, Get, Post, Put, Delete, Body, Param, Query,
  UseInterceptors, UseFilters, HttpCode, HttpStatus, ParseUUIDPipe, ValidationPipe, ForbiddenException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiOkResponse, ApiCreatedResponse, ApiNotFoundResponse, ApiBody } from '@nestjs/swagger';
import { Roles, Permissions } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { BusinessRole } from '../../core/roles/roles.enum';
import { RequestIdInterceptor } from '../../common/interceptors/request-id.interceptor';
import { TransformInterceptor } from '../../common/guards/transform.interceptor';
import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { PosService } from './pos.service';
import { CreatePosDto, UpdatePosDto, RefundPosDto, ReconcileDrawerDto, PosQueryDto } from './pos.dto';

interface AuthUser {
  userId: string;
  tenantId?: string;
  branchId?: string;
  /** Outlet selected for this request, validated by TenantContextInterceptor. */
  activeBranchId?: string;
}

@ApiTags('Point of sale')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
@Controller('pos')
export class PosController {
  constructor(private readonly service: PosService) {}

  @Post()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER)
  @Permissions('pos.sales')
  @ApiOperation({ summary: 'Record a sale' })
  @ApiCreatedResponse({ description: 'Sale recorded' })
  @HttpCode(HttpStatus.CREATED)
  async create(@Body(ValidationPipe) dto: CreatePosDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.create(dto, user.tenantId, user.activeBranchId || user.branchId, user.userId);
    return { status: 'success', message: 'Sale recorded', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER, BusinessRole.AUDITOR)
  @Permissions('pos.sales', 'pos.receipts')
  @ApiOperation({ summary: 'List sales' })
  @ApiOkResponse({ description: 'Paginated sales' })
  async list(@Query(ValidationPipe) query: PosQueryDto, @CurrentUser() user: AuthUser) {
    if (user.branchId && query.branchId && user.branchId !== query.branchId) {
      throw new ForbiddenException('You cannot view POS sales for another outlet');
    }
    if (user.branchId) query.branchId = user.branchId;
    const result = await this.service.findAll(query, user.tenantId);
    return {
      status: 'success', message: 'Sales retrieved', data: result,
      meta: { timestamp: new Date().toISOString(), pagination: { page: result.page, limit: result.limit, totalItems: result.total, totalPages: result.totalPages } },
    };
  }

  @Get('held')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER)
  @Permissions('pos.salesHold')
  @ApiOperation({ summary: 'List held sales' })
  @ApiOkResponse({ description: 'Held sales' })
  async listHeld(@Query(ValidationPipe) query: PosQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.listHeld(query, user.tenantId);
    return { status: 'success', message: 'Held sales retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post(':id/hold')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER)
  @Permissions('pos.salesHold')
  @ApiOperation({ summary: 'Hold a sale' })
  @ApiBody({ schema: { type: 'object', properties: { notes: { type: 'string' } }, example: { notes: 'Held for later' } }, required: false })
  @HttpCode(HttpStatus.OK)
  async hold(@Param('id', ParseUUIDPipe) id: string, @Body() dto: any, @CurrentUser() user: AuthUser) {
    const result = await this.service.hold(id, dto, user.tenantId);
    return { status: 'success', message: 'Sale held', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post(':id/resume')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER)
  @Permissions('pos.salesResume')
  @ApiOperation({ summary: 'Resume a held sale (moves stock)' })
  @ApiBody({ schema: { type: 'object', properties: { notes: { type: 'string' } }, example: { notes: 'Resuming sale' } }, required: false })
  @HttpCode(HttpStatus.OK)
  async resume(@Param('id', ParseUUIDPipe) id: string, @Body() dto: any, @CurrentUser() user: AuthUser) {
    const result = await this.service.resume(id, dto, user.tenantId, user.userId);
    return { status: 'success', message: 'Sale resumed', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post(':id/refund')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('pos.salesRefund')
  @ApiOperation({ summary: 'Refund a sale and restock items' })
  @HttpCode(HttpStatus.OK)
  async refund(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: RefundPosDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.refund(id, dto, user.tenantId, user.userId);
    return { status: 'success', message: 'Sale refunded', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post(':id/return')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('pos.salesRefund')
  @ApiOperation({ summary: 'Return a sale and restock items' })
  @HttpCode(HttpStatus.OK)
  async returnSale(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: RefundPosDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.returnSale(id, dto, user.tenantId, user.userId);
    return { status: 'success', message: 'Sale returned', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('today-summary')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER)
  @Permissions('pos.sales', 'pos.receipts')
  @ApiOperation({ summary: "Today's sales summary" })
  @ApiOkResponse({ description: 'Summary' })
  async todaySummary(@CurrentUser() user: AuthUser) {
    const result = await this.service.todaySummary(user.tenantId, user.activeBranchId || user.branchId);
    return { status: 'success', message: 'Summary retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post('cash-drawer/reconcile')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER)
  @Permissions('pos.cashRegisterReconcile')
  @ApiOperation({ summary: 'Reconcile the cash drawer against cash sales' })
  @HttpCode(HttpStatus.OK)
  async reconcile(@Body(ValidationPipe) dto: ReconcileDrawerDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.reconcileDrawer(dto, user.tenantId, user.activeBranchId || user.branchId);
    return { status: 'success', message: 'Drawer reconciled', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER, BusinessRole.AUDITOR)
  @Permissions('pos.sales', 'pos.receipts')
  @ApiOperation({ summary: 'Get a sale with its items' })
  @ApiOkResponse({ description: 'Sale' })
  @ApiNotFoundResponse({ description: 'Not found' })
  async findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const result = await this.service.findOne(id, user.tenantId);
    return { status: 'success', message: 'Sale retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Put(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('pos.sales')
  @ApiOperation({ summary: 'Update a sale' })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: UpdatePosDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.update(id, dto, user.tenantId);
    return { status: 'success', message: 'Sale updated', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Delete(':id')
  @Roles(BusinessRole.BUSINESS_OWNER)
  @Permissions('pos.sales')
  @ApiOperation({ summary: 'Delete a sale' })
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.service.remove(id, user.tenantId);
    return { status: 'success', message: 'Sale deleted', meta: { timestamp: new Date().toISOString() } };
  }
}
