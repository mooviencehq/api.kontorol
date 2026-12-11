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
import { CashRegisterService } from './cash-register.service';
import {
  CreateCashRegisterDto, OpenSessionDto, CloseSessionDto, ReconcileSessionDto, CashRegisterQueryDto, RecordCashMovementDto,
} from './cash-register.dto';

interface AuthUser { userId: string; tenantId?: string; branchId?: string; }

@ApiTags('Cash register')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
@Controller('cash-register')
export class CashRegisterController {
  constructor(private readonly service: CashRegisterService) {}

  @Post()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER)
  @Permissions('pos.cashRegisterOpen')
  @ApiOperation({ summary: 'Open a cash session' })
  @ApiCreatedResponse({ description: 'Created' })
  @HttpCode(HttpStatus.CREATED)
  async create(@Body(ValidationPipe) dto: CreateCashRegisterDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.create(dto, user.tenantId, user.branchId, user.userId);
    return { status: 'success', message: 'Cash session created', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post('open')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER)
  @Permissions('pos.cashRegisterOpen')
  @ApiOperation({ summary: 'Open a cash session (guarded against double-open)' })
  @HttpCode(HttpStatus.CREATED)
  async open(@Body(ValidationPipe) dto: OpenSessionDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.open(dto, user.tenantId, user.branchId, user.userId);
    return { status: 'success', message: 'Cash session opened', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER, BusinessRole.AUDITOR)
  @Permissions('pos.cashRegisterManage')
  @ApiOperation({ summary: 'List cash sessions' })
  @ApiOkResponse({ description: 'Paginated sessions' })
  async list(@Query(ValidationPipe) query: CashRegisterQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.findAll(query, user.tenantId, user.branchId);
    return {
      status: 'success', message: 'Cash sessions retrieved', data: result,
      meta: { timestamp: new Date().toISOString(), pagination: { page: result.page, limit: result.limit, totalItems: result.total, totalPages: result.totalPages } },
    };
  }

  @Get('current')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER)
  @Permissions('pos.cashRegisterOpen')
  @ApiOperation({ summary: 'Get the currently open session' })
  @ApiOkResponse({ description: 'Current session' })
  async current(@CurrentUser() user: AuthUser) {
    const result = await this.service.current(user.tenantId, user.branchId);
    return { status: 'success', message: result ? 'Current session retrieved' : 'No open session', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post(':id/close')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER)
  @Permissions('pos.cashRegisterReconcile')
  @ApiOperation({ summary: 'Close a session (computes expected from cash sales)' })
  @HttpCode(HttpStatus.OK)
  async close(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: CloseSessionDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.close(id, dto, user.tenantId, user.userId, user.branchId);
    return { status: 'success', message: 'Cash session closed', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post(':id/reconcile')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER)
  @Permissions('pos.cashRegisterReconcile')
  @ApiOperation({ summary: 'Reconcile a session against counted cash' })
  @HttpCode(HttpStatus.OK)
  async reconcile(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: ReconcileSessionDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.reconcile(id, dto, user.tenantId, user.userId, user.branchId);
    return { status: 'success', message: 'Cash session reconciled', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER, BusinessRole.AUDITOR)
  @Permissions('pos.cashRegisterManage')
  @ApiOperation({ summary: 'Get a cash session' })
  @ApiOkResponse({ description: 'Session' })
  @ApiNotFoundResponse({ description: 'Not found' })
  async findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const result = await this.service.findOne(id, user.tenantId, user.branchId);
    return { status: 'success', message: 'Cash session retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Put(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('pos.cashRegisterManage')
  @ApiOperation({ summary: 'Update an open session' })
  @ApiBody({ schema: { type: 'object', properties: { openedByName: { type: 'string' }, openingBalance: { type: 'number' }, notes: { type: 'string' } }, example: { openedByName: 'John', openingBalance: 1000, notes: 'Updated' } }, required: false })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: any, @CurrentUser() user: AuthUser) {
    const result = await this.service.update(id, dto, user.tenantId, user.branchId);
    return { status: 'success', message: 'Cash session updated', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post(':id/movements')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER)
  @Permissions('pos.cashRegisterManage')
  @ApiOperation({ summary: 'Record a deposit or withdrawal on an open cash register' })
  @ApiCreatedResponse({ description: 'Cash movement recorded and included in expected cash reconciliation' })
  @HttpCode(HttpStatus.CREATED)
  async recordMovement(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: RecordCashMovementDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.recordMovement(id, dto, user.tenantId, user.branchId, user.userId);
    return { status: 'success', message: 'Cash movement recorded', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Delete(':id')
  @Roles(BusinessRole.BUSINESS_OWNER)
  @Permissions('pos.cashRegisterManage')
  @ApiOperation({ summary: 'Delete a session' })
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.service.remove(id, user.tenantId, user.branchId);
    return { status: 'success', message: 'Cash session deleted', meta: { timestamp: new Date().toISOString() } };
  }
}
