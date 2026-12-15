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
import { ReportsService } from './reports.service';
import {
  CompareReportsDto, CreateReportScheduleDto, CreateReportsDto,
  UpdateReportScheduleDto, UpdateReportsDto,
} from './reports.dto';

interface AuthUser { userId: string; tenantId?: string; branchId?: string; }

@ApiTags('Reports')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
@Controller('reports')
export class ReportsController {
  constructor(private readonly service: ReportsService) {}

  @Post()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('reports.view', 'reports.export')
  @ApiOperation({ summary: 'Create report snapshot' })
  @ApiCreatedResponse({ description: 'Created' })
  @HttpCode(HttpStatus.CREATED)
  async create(@Body(ValidationPipe) dto: CreateReportsDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.create(dto, user.tenantId, user.branchId);
    return { status: 'success', message: 'Report created', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR, BusinessRole.ACCOUNTANT)
  @Permissions('reports.view')
  @ApiOperation({ summary: 'List report snapshots' })
  @ApiOkResponse({ description: 'List' })
  async list(@Query(ValidationPipe) query: ListQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.findAll(query, user.tenantId);
    return {
      status: 'success', message: 'Reports retrieved', data: result,
      meta: { timestamp: new Date().toISOString(), pagination: { page: result.page, limit: result.limit, totalItems: result.total, totalPages: result.totalPages } },
    };
  }

  @Get('sales-summary')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR, BusinessRole.ACCOUNTANT, BusinessRole.CASHIER)
  @Permissions('reports.sales', 'reports.view')
  @ApiOperation({ summary: 'Sales summary report' })
  @HttpCode(HttpStatus.OK)
  async salesSummary(@Query(ValidationPipe) query: ListQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.salesSummary(query || {}, user.tenantId);
    return { status: 'success', message: 'Sales summary report retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('inventory-valuation')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR, BusinessRole.INVENTORY_OFFICER)
  @Permissions('reports.inventory', 'reports.view')
  @ApiOperation({ summary: 'Inventory valuation' })
  @HttpCode(HttpStatus.OK)
  async inventoryValuation(@Query(ValidationPipe) query: ListQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.inventoryValuation(query || {}, user.tenantId);
    return { status: 'success', message: 'Inventory valuation retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('top-products')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR, BusinessRole.SALES_REPRESENTATIVE)
  @Permissions('reports.sales', 'reports.view')
  @ApiOperation({ summary: 'Top products' })
  @HttpCode(HttpStatus.OK)
  async topProducts(@Query(ValidationPipe) query: ListQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.topProducts(query || {}, user.tenantId);
    return { status: 'success', message: 'Top products retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('low-stock')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR, BusinessRole.INVENTORY_OFFICER)
  @Permissions('reports.inventory', 'reports.view')
  @ApiOperation({ summary: 'Low stock report' })
  @HttpCode(HttpStatus.OK)
  async lowStock(@Query(ValidationPipe) query: ListQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.lowStock(query || {}, user.tenantId);
    return { status: 'success', message: 'Low stock report retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('tax-report')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR, BusinessRole.ACCOUNTANT)
  @Permissions('reports.tax', 'reports.view')
  @ApiOperation({ summary: 'Tax report' })
  @HttpCode(HttpStatus.OK)
  async taxReport(@Query(ValidationPipe) query: ListQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.taxReport(query || {}, user.tenantId);
    return { status: 'success', message: 'Tax report retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('profit-loss')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR, BusinessRole.ACCOUNTANT)
  @Permissions('reports.profit', 'reports.view')
  @ApiOperation({ summary: 'Profit and loss' })
  @HttpCode(HttpStatus.OK)
  async profitLoss(@Query(ValidationPipe) query: ListQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.profitLoss(query || {}, user.tenantId);
    return { status: 'success', message: 'Profit and loss retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('balance-sheet')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.AUDITOR, BusinessRole.ACCOUNTANT)
  @Permissions('reports.profit', 'reports.view')
  @ApiOperation({ summary: 'Management balance sheet as of a date (to)' })
  async balanceSheet(@Query(ValidationPipe) query: ListQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.balanceSheet(query || {}, user.tenantId);
    return { status: 'success', message: 'Balance sheet retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('cash-flow')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.AUDITOR, BusinessRole.ACCOUNTANT)
  @Permissions('reports.profit', 'reports.view')
  @ApiOperation({ summary: 'Cash flow for a period' })
  async cashFlow(@Query(ValidationPipe) query: ListQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.cashFlow(query || {}, user.tenantId);
    return { status: 'success', message: 'Cash flow retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post('schedules/:id/send-now')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.ACCOUNTANT)
  @Permissions('reports.view')
  @ApiOperation({ summary: 'Send a scheduled report immediately' })
  @HttpCode(HttpStatus.OK)
  async sendNow(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const schedule = await this.service.getSchedule(id, user.tenantId);
    await this.service.deliverSchedule(schedule);
    const result = await this.service.getSchedule(id, user.tenantId);
    return { status: 'success', message: result.lastDeliveryMessage || 'Report sent', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post('compare')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR, BusinessRole.ACCOUNTANT)
  @Permissions('reports.view')
  @ApiOperation({ summary: 'Compare sales and finance metrics across two date ranges' })
  async compare(@Body(ValidationPipe) dto: CompareReportsDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.compare(dto, user.tenantId);
    return { status: 'success', message: 'Report comparison retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post('schedules')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('reports.export')
  @ApiOperation({ summary: 'Persist a recurring report schedule configuration' })
  @HttpCode(HttpStatus.CREATED)
  async createSchedule(@Body(ValidationPipe) dto: CreateReportScheduleDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.createSchedule(dto, user.tenantId, user.branchId, user.userId);
    return {
      status: 'success',
      message: 'Schedule configuration saved; delivery is unavailable until a scheduler and email provider are configured',
      data: result,
      meta: { timestamp: new Date().toISOString() },
    };
  }

  @Get('schedules')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR, BusinessRole.ACCOUNTANT)
  @Permissions('reports.view')
  @ApiOperation({ summary: 'List persisted report schedules and delivery status' })
  async listSchedules(@CurrentUser() user: AuthUser) {
    const result = await this.service.listSchedules(user.tenantId);
    return { status: 'success', message: 'Report schedules retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('schedules/:id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR, BusinessRole.ACCOUNTANT)
  @Permissions('reports.view')
  async getSchedule(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const result = await this.service.getSchedule(id, user.tenantId);
    return { status: 'success', message: 'Report schedule retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Put('schedules/:id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('reports.export')
  async updateSchedule(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(ValidationPipe) dto: UpdateReportScheduleDto,
    @CurrentUser() user: AuthUser,
  ) {
    const result = await this.service.updateSchedule(id, dto, user.tenantId);
    return {
      status: 'success',
      message: 'Report schedule updated; delivery remains unavailable until a scheduler and email provider are configured',
      data: result,
      meta: { timestamp: new Date().toISOString() },
    };
  }

  @Delete('schedules/:id')
  @Roles(BusinessRole.BUSINESS_OWNER)
  @Permissions('reports.export')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeSchedule(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.service.removeSchedule(id, user.tenantId);
    return { status: 'success', message: 'Report schedule deleted', meta: { timestamp: new Date().toISOString() } };
  }

  @Get(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR)
  @Permissions('reports.view')
  @ApiOperation({ summary: 'Get by id' })
  @ApiOkResponse({ description: 'Found' })
  @ApiNotFoundResponse({ description: 'Not found' })
  async findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const result = await this.service.findOne(id, user.tenantId);
    return { status: 'success', message: 'Report retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Put(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('reports.view', 'reports.export')
  @ApiOperation({ summary: 'Update' })
  @ApiOkResponse({ description: 'Updated' })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: UpdateReportsDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.update(id, dto, user.tenantId);
    return { status: 'success', message: 'Report updated', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Delete(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('reports.view', 'reports.export')
  @ApiOperation({ summary: 'Delete' })
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.service.remove(id, user.tenantId);
    return { status: 'success', message: 'Report deleted', meta: { timestamp: new Date().toISOString() } };
  }
}
