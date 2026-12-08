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
import { CustomersService } from './customers.service';
import {
  CreateCustomersDto, UpdateCustomersDto, AdjustCreditDto, CustomersQueryDto,
  CreateCustomerGroupDto, UpdateCustomerGroupDto,
} from './customers.dto';

interface AuthUser {
  userId: string;
  tenantId?: string;
  branchId?: string;
}

@ApiTags('Customers')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
@Controller('customers')
export class CustomersController {
  constructor(private readonly service: CustomersService) {}

  @Post('groups')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('customers.create')
  @ApiOperation({ summary: 'Create a tenant-scoped customer group' })
  @HttpCode(HttpStatus.CREATED)
  async createGroup(@Body(ValidationPipe) dto: CreateCustomerGroupDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.createGroup(dto, user.tenantId);
    return { status: 'success', message: 'Customer group created', data: result };
  }

  @Get('groups')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER, BusinessRole.SALES_REPRESENTATIVE, BusinessRole.AUDITOR)
  @Permissions('customers.view')
  @ApiOperation({ summary: 'List tenant-scoped customer groups' })
  async listGroups(@CurrentUser() user: AuthUser) {
    const result = await this.service.listGroups(user.tenantId);
    return { status: 'success', message: 'Customer groups retrieved', data: result };
  }

  @Put('groups/:id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('customers.edit')
  @ApiOperation({ summary: 'Update a customer group' })
  async updateGroup(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: UpdateCustomerGroupDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.updateGroup(id, dto, user.tenantId);
    return { status: 'success', message: 'Customer group updated', data: result };
  }

  @Delete('groups/:id')
  @Roles(BusinessRole.BUSINESS_OWNER)
  @Permissions('customers.delete')
  @ApiOperation({ summary: 'Delete an unassigned customer group' })
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteGroup(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.service.deleteGroup(id, user.tenantId);
  }

  @Post()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER, BusinessRole.SALES_REPRESENTATIVE)
  @Permissions('customers.create')
  @ApiOperation({ summary: 'Create a customer' })
  @ApiCreatedResponse({ description: 'Created' })
  @HttpCode(HttpStatus.CREATED)
  async create(@Body(ValidationPipe) dto: CreateCustomersDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.create(dto, user.tenantId, user.branchId);
    return { status: 'success', message: 'Customer created', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER, BusinessRole.SALES_REPRESENTATIVE, BusinessRole.AUDITOR)
  @Permissions('customers.view')
  @ApiOperation({ summary: 'List customers' })
  @ApiOkResponse({ description: 'Paginated customers' })
  async list(@Query(ValidationPipe) query: CustomersQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.findAll(query, user.tenantId);
    return {
      status: 'success', message: 'Customers retrieved', data: result,
      meta: { timestamp: new Date().toISOString(), pagination: { page: result.page, limit: result.limit, totalItems: result.total, totalPages: result.totalPages } },
    };
  }

  @Get(':id/statement')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.ACCOUNTANT, BusinessRole.SALES_REPRESENTATIVE, BusinessRole.AUDITOR)
  @Permissions('customers.statements')
  @ApiOperation({ summary: 'Customer statement with ledger and orders' })
  @ApiOkResponse({ description: 'Statement' })
  async statement(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const result = await this.service.getStatement(id, user.tenantId);
    return { status: 'success', message: 'Statement generated', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post(':id/adjust-credit')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.ACCOUNTANT)
  @Permissions('customers.credit')
  @ApiOperation({ summary: 'Apply a credit movement to a customer' })
  @HttpCode(HttpStatus.OK)
  async adjustCredit(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: AdjustCreditDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.adjustCredit(id, dto, user.tenantId, user.userId);
    return { status: 'success', message: 'Credit adjusted', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER, BusinessRole.SALES_REPRESENTATIVE, BusinessRole.AUDITOR)
  @Permissions('customers.view')
  @ApiOperation({ summary: 'Get a customer' })
  @ApiOkResponse({ description: 'Customer' })
  @ApiNotFoundResponse({ description: 'Not found' })
  async findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const result = await this.service.findOne(id, user.tenantId);
    return { status: 'success', message: 'Customer retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Put(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.SALES_REPRESENTATIVE)
  @Permissions('customers.edit')
  @ApiOperation({ summary: 'Update a customer' })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: UpdateCustomersDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.update(id, dto, user.tenantId);
    return { status: 'success', message: 'Customer updated', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Delete(':id')
  @Roles(BusinessRole.BUSINESS_OWNER)
  @Permissions('customers.delete')
  @ApiOperation({ summary: 'Delete a customer' })
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.service.remove(id, user.tenantId);
    return { status: 'success', message: 'Customer deleted', meta: { timestamp: new Date().toISOString() } };
  }
}
