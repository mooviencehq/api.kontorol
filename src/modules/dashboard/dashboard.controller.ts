import { ListQueryDto } from '../../common/dto/list-query.dto';
import {
  Controller, Get, Post, Put, Delete, Body, Param, Query,
  UseInterceptors, UseFilters, HttpCode, HttpStatus, ParseUUIDPipe, ValidationPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiOkResponse, ApiCreatedResponse, ApiNotFoundResponse } from '@nestjs/swagger';
import { Roles, Permissions } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { BusinessRole } from '../../core/roles/roles.enum';
import { RequestIdInterceptor } from '../../common/interceptors/request-id.interceptor';
import { TransformInterceptor } from '../../common/guards/transform.interceptor';
import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { DashboardService } from './dashboard.service';
import { CreateDashboardDto, UpdateDashboardDto } from './dashboard.dto';

interface AuthUser { userId: string; tenantId?: string; branchId?: string; }

@ApiTags('Dashboard')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly service: DashboardService) {}

  @Get('overview')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER, BusinessRole.AUDITOR, BusinessRole.ACCOUNTANT, BusinessRole.INVENTORY_OFFICER, BusinessRole.SALES_REPRESENTATIVE, BusinessRole.PROCUREMENT_OFFICER)
  @Permissions('dashboard.view')
  @ApiOperation({ summary: 'Dashboard overview' })
  @HttpCode(HttpStatus.OK)
  async overview(@Query(ValidationPipe) query: ListQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.overview(query || {}, user.tenantId);
    // service expects tenantId as second arg; pass query without tenantId duplication handled below
    return { status: 'success', message: 'Dashboard overview retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('sales-chart')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER, BusinessRole.AUDITOR, BusinessRole.ACCOUNTANT)
  @Permissions('dashboard.view')
  @ApiOperation({ summary: 'Sales chart data' })
  @HttpCode(HttpStatus.OK)
  async salesChart(@Query(ValidationPipe) query: ListQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.salesChart(query || {}, user.tenantId);
    return { status: 'success', message: 'Sales chart data retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('top-products')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER, BusinessRole.AUDITOR, BusinessRole.ACCOUNTANT, BusinessRole.INVENTORY_OFFICER, BusinessRole.SALES_REPRESENTATIVE)
  @Permissions('dashboard.view')
  @ApiOperation({ summary: 'Top products' })
  @HttpCode(HttpStatus.OK)
  async topProducts(@Query(ValidationPipe) query: ListQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.topProducts(query || {}, user.tenantId);
    return { status: 'success', message: 'Top products retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('low-stock')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.INVENTORY_OFFICER)
  @Permissions('dashboard.view')
  @ApiOperation({ summary: 'Low stock alerts' })
  @HttpCode(HttpStatus.OK)
  async lowStock(@Query(ValidationPipe) query: ListQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.lowStock(query || {}, user.tenantId);
    return { status: 'success', message: 'Low stock alerts retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('dashboard.manage')
  @ApiOperation({ summary: 'Create dashboard widget' })
  @ApiCreatedResponse({ description: 'Created' })
  @HttpCode(HttpStatus.CREATED)
  async create(@Body(ValidationPipe) dto: CreateDashboardDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.create(dto, user.tenantId, user.branchId);
    return { status: 'success', message: 'Dashboard widget created', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR)
  @Permissions('dashboard.view')
  @ApiOperation({ summary: 'List dashboard widgets' })
  @ApiOkResponse({ description: 'List' })
  async list(@Query(ValidationPipe) query: ListQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.findAll(query, user.tenantId);
    return {
      status: 'success', message: 'Dashboard widgets retrieved', data: result,
      meta: { timestamp: new Date().toISOString(), pagination: { page: result.page, limit: result.limit, totalItems: result.total, totalPages: result.totalPages } },
    };
  }

  @Get(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR)
  @Permissions('dashboard.view')
  @ApiOperation({ summary: 'Get by id' })
  @ApiOkResponse({ description: 'Found' })
  @ApiNotFoundResponse({ description: 'Not found' })
  async findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const result = await this.service.findOne(id, user.tenantId);
    return { status: 'success', message: 'Dashboard widget retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Put(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('dashboard.manage')
  @ApiOperation({ summary: 'Update' })
  @ApiOkResponse({ description: 'Updated' })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: UpdateDashboardDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.update(id, dto, user.tenantId);
    return { status: 'success', message: 'Dashboard widget updated', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Delete(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('dashboard.manage')
  @ApiOperation({ summary: 'Delete' })
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.service.remove(id, user.tenantId);
    return { status: 'success', message: 'Dashboard widget deleted', meta: { timestamp: new Date().toISOString() } };
  }
}
