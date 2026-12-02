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
import { SuppliersService } from './suppliers.service';
import {
  CreateSuppliersDto, UpdateSuppliersDto, RecordSupplierPaymentDto, SuppliersQueryDto,
} from './suppliers.dto';

interface AuthUser { userId: string; tenantId?: string; branchId?: string; }

@ApiTags('Suppliers')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly service: SuppliersService) {}

  @Post()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.PROCUREMENT_OFFICER)
  @Permissions('suppliers.create')
  @ApiOperation({ summary: 'Create a supplier' })
  @ApiCreatedResponse({ description: 'Created' })
  @HttpCode(HttpStatus.CREATED)
  async create(@Body(ValidationPipe) dto: CreateSuppliersDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.create(dto, user.tenantId, user.branchId);
    return { status: 'success', message: 'Supplier created', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.PROCUREMENT_OFFICER, BusinessRole.ACCOUNTANT, BusinessRole.AUDITOR)
  @Permissions('suppliers.view')
  @ApiOperation({ summary: 'List suppliers' })
  @ApiOkResponse({ description: 'Paginated suppliers' })
  async list(@Query(ValidationPipe) query: SuppliersQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.findAll(query, user.tenantId);
    return {
      status: 'success', message: 'Suppliers retrieved', data: result,
      meta: { timestamp: new Date().toISOString(), pagination: { page: result.page, limit: result.limit, totalItems: result.total, totalPages: result.totalPages } },
    };
  }

  @Post(':id/payment')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.ACCOUNTANT, BusinessRole.PROCUREMENT_OFFICER)
  @Permissions('suppliers.payments')
  @ApiOperation({ summary: 'Record a payment to a supplier' })
  @HttpCode(HttpStatus.OK)
  async payment(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: RecordSupplierPaymentDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.recordPayment(id, dto, user.tenantId, user.userId);
    return { status: 'success', message: 'Payment recorded', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get(':id/statement')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.ACCOUNTANT, BusinessRole.PROCUREMENT_OFFICER, BusinessRole.AUDITOR)
  @Permissions('suppliers.statements')
  @ApiOperation({ summary: 'Supplier statement' })
  @ApiOkResponse({ description: 'Statement' })
  async statement(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const result = await this.service.getStatement(id, user.tenantId);
    return { status: 'success', message: 'Statement generated', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get(':id/balance')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.ACCOUNTANT, BusinessRole.PROCUREMENT_OFFICER, BusinessRole.AUDITOR)
  @Permissions('suppliers.balances')
  @ApiOperation({ summary: 'Supplier balance' })
  @ApiOkResponse({ description: 'Balance' })
  async balance(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const result = await this.service.getBalance(id, user.tenantId);
    return { status: 'success', message: 'Balance retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.PROCUREMENT_OFFICER, BusinessRole.ACCOUNTANT, BusinessRole.AUDITOR)
  @Permissions('suppliers.view')
  @ApiOperation({ summary: 'Get a supplier' })
  @ApiOkResponse({ description: 'Supplier' })
  @ApiNotFoundResponse({ description: 'Not found' })
  async findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const result = await this.service.findOne(id, user.tenantId);
    return { status: 'success', message: 'Supplier retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Put(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.PROCUREMENT_OFFICER)
  @Permissions('suppliers.edit')
  @ApiOperation({ summary: 'Update a supplier' })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: UpdateSuppliersDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.update(id, dto, user.tenantId);
    return { status: 'success', message: 'Supplier updated', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Delete(':id')
  @Roles(BusinessRole.BUSINESS_OWNER)
  @Permissions('suppliers.delete')
  @ApiOperation({ summary: 'Delete a supplier' })
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.service.remove(id, user.tenantId);
    return { status: 'success', message: 'Supplier deleted', meta: { timestamp: new Date().toISOString() } };
  }
}
