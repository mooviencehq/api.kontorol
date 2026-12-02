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
import { FinanceService } from './finance.service';
import {
  CreateFinanceDto, UpdateFinanceDto, FinanceQueryDto, FinanceReportQueryDto,
} from './finance.dto';

interface AuthUser { userId: string; tenantId?: string; branchId?: string; }

@ApiTags('Finance')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
@Controller('finance')
export class FinanceController {
  constructor(private readonly service: FinanceService) {}

  @Post()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.ACCOUNTANT)
  @Permissions('expenses.create', 'income.create')
  @ApiOperation({ summary: 'Record an expense or income entry' })
  @ApiCreatedResponse({ description: 'Created' })
  @HttpCode(HttpStatus.CREATED)
  async create(@Body(ValidationPipe) dto: CreateFinanceDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.create(dto, user.tenantId, user.branchId, user.userId);
    return { status: 'success', message: 'Finance record created', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.ACCOUNTANT, BusinessRole.AUDITOR)
  @Permissions('expenses.view', 'income.view')
  @ApiOperation({ summary: 'List finance records' })
  @ApiOkResponse({ description: 'Paginated records' })
  async list(@Query(ValidationPipe) query: FinanceQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.findAll(query, user.tenantId);
    return {
      status: 'success', message: 'Finance records retrieved', data: result,
      meta: { timestamp: new Date().toISOString(), pagination: { page: result.page, limit: result.limit, totalItems: result.total, totalPages: result.totalPages } },
    };
  }

  @Get('summary')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.ACCOUNTANT, BusinessRole.AUDITOR)
  @Permissions('financialDashboard', 'expenses.view')
  @ApiOperation({ summary: 'Financial summary for a period' })
  @ApiOkResponse({ description: 'Summary' })
  async summary(@Query(ValidationPipe) query: FinanceReportQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.summary(query, user.tenantId);
    return { status: 'success', message: 'Summary retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('expenses/by-category')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.ACCOUNTANT, BusinessRole.AUDITOR)
  @Permissions('expenses.view')
  @ApiOperation({ summary: 'Expenses grouped by category' })
  @ApiOkResponse({ description: 'Breakdown' })
  async expensesByCategory(@Query(ValidationPipe) query: FinanceReportQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.expensesByCategory(query, user.tenantId);
    return { status: 'success', message: 'Expenses by category retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('income/by-source')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.ACCOUNTANT, BusinessRole.AUDITOR)
  @Permissions('income.view')
  @ApiOperation({ summary: 'Income grouped by source' })
  @ApiOkResponse({ description: 'Breakdown' })
  async incomeBySource(@Query(ValidationPipe) query: FinanceReportQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.incomeBySource(query, user.tenantId);
    return { status: 'success', message: 'Income by source retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.ACCOUNTANT, BusinessRole.AUDITOR)
  @Permissions('expenses.view', 'income.view')
  @ApiOperation({ summary: 'Get a finance record' })
  @ApiOkResponse({ description: 'Record' })
  @ApiNotFoundResponse({ description: 'Not found' })
  async findOne(@Param('id', ParseUUIDPipe) id: string, @Query('type') type: string, @CurrentUser() user: AuthUser) {
    const result = await this.service.findOne(id, user.tenantId, type);
    return { status: 'success', message: 'Finance record retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Put(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.ACCOUNTANT)
  @Permissions('expenses.edit', 'income.edit')
  @ApiOperation({ summary: 'Update a finance record' })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: UpdateFinanceDto, @Query('type') type: string, @CurrentUser() user: AuthUser) {
    const result = await this.service.update(id, dto, user.tenantId, type);
    return { status: 'success', message: 'Finance record updated', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Delete(':id')
  @Roles(BusinessRole.BUSINESS_OWNER)
  @Permissions('expenses.delete', 'income.delete')
  @ApiOperation({ summary: 'Delete a finance record' })
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseUUIDPipe) id: string, @Query('type') type: string, @CurrentUser() user: AuthUser) {
    await this.service.remove(id, user.tenantId, type);
    return { status: 'success', message: 'Finance record deleted', meta: { timestamp: new Date().toISOString() } };
  }
}
