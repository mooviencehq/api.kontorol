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
import { MissedSalesService } from './missed-sales.service';
import {
  CreateMissedSalesDto, UpdateMissedSalesDto, MatchMissedSalesDto,
} from './missed-sales.dto';

interface AuthUser { userId: string; tenantId?: string; branchId?: string; }

@ApiTags('Missed sales')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
@Controller('missed-sales')
export class MissedSalesController {
  constructor(private readonly service: MissedSalesService) {}

  @Post()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('missedSales.view', 'missedSales.match')
  @ApiOperation({ summary: 'Create a missed sale record' })
  @ApiCreatedResponse({ description: 'Created' })
  @HttpCode(HttpStatus.CREATED)
  async create(@Body(ValidationPipe) dto: CreateMissedSalesDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.create(dto, user.tenantId, user.branchId, user.userId);
    return { status: 'success', message: 'Missed sale created', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER, BusinessRole.AUDITOR)
  @Permissions('missedSales.view', 'pos.sales')
  @ApiOperation({ summary: 'List missed sales' })
  @ApiOkResponse({ description: 'List' })
  async list(@Query(ValidationPipe) query: ListQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.findAll(query, user.tenantId);
    return {
      status: 'success', message: 'Missed sales retrieved', data: result,
      meta: { timestamp: new Date().toISOString(), pagination: { page: result.page, limit: result.limit, totalItems: result.total, totalPages: result.totalPages } },
    };
  }

  @Get('stats')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('missedSales.view')
  @ApiOperation({ summary: 'Missed sales stats' })
  @HttpCode(HttpStatus.OK)
  async stats(@Query(ValidationPipe) query: ListQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.stats(query || {}, user.tenantId);
    return { status: 'success', message: 'Missed sales stats retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post(':id/match')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('missedSales.match')
  @ApiOperation({ summary: 'Match missed sale to an order' })
  @HttpCode(HttpStatus.OK)
  async match(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: MatchMissedSalesDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.match(id, dto, user.tenantId, user.userId);
    return { status: 'success', message: 'Missed sale matched', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR)
  @Permissions('missedSales.view')
  @ApiOperation({ summary: 'Get by id' })
  @ApiOkResponse({ description: 'Found' })
  @ApiNotFoundResponse({ description: 'Not found' })
  async findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const result = await this.service.findOne(id, user.tenantId);
    return { status: 'success', message: 'Missed sale retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Put(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('missedSales.view', 'missedSales.match')
  @ApiOperation({ summary: 'Update' })
  @ApiOkResponse({ description: 'Updated' })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: UpdateMissedSalesDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.update(id, dto, user.tenantId);
    return { status: 'success', message: 'Missed sale updated', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Delete(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('missedSales.view')
  @ApiOperation({ summary: 'Delete' })
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.service.remove(id, user.tenantId);
    return { status: 'success', message: 'Missed sale deleted', meta: { timestamp: new Date().toISOString() } };
  }
}
