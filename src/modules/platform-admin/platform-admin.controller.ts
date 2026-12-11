import { ListQueryDto } from '../../common/dto/list-query.dto';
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
import { PlatformAdminService } from './platform-admin.service';
import { CreatePlatformAdminDto, UpdatePlatformAdminDto } from './platform-admin.dto';

interface AuthUser { userId: string; tenantId?: string; branchId?: string; }

const PLATFORM_ROLES = [BusinessRole.PLATFORM_ADMIN, BusinessRole.SUPPORT_AGENT, BusinessRole.BILLING_ADMIN];

@ApiTags('Platform admin')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
@Controller('platform-admin')
export class PlatformAdminController {
  constructor(private readonly service: PlatformAdminService) {}

  @Post('support-tickets')
  @Roles(...PLATFORM_ROLES)
  @Permissions('support.manage', 'support.view')
  @ApiOperation({ summary: 'Create support ticket' })
  @ApiCreatedResponse({ description: 'Created' })
  @HttpCode(HttpStatus.CREATED)
  async createTicket(@Body(ValidationPipe) dto: CreatePlatformAdminDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.createTicket({ ...dto, createdBy: dto.createdBy || user.userId }, user.tenantId);
    return { status: 'success', message: 'Support ticket created', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('support-tickets')
  @Roles(...PLATFORM_ROLES)
  @Permissions('support.view')
  @ApiOperation({ summary: 'List support tickets' })
  @ApiOkResponse({ description: 'List' })
  async listTickets(@Query(ValidationPipe) query: ListQueryDto) {
    const result = await this.service.listTickets(query || {});
    return {
      status: 'success', message: 'Support tickets retrieved', data: result,
      meta: { timestamp: new Date().toISOString(), pagination: { page: result.page, limit: result.limit, totalItems: result.total, totalPages: result.totalPages } },
    };
  }

  @Put('support-tickets/:id')
  @Roles(...PLATFORM_ROLES)
  @Permissions('support.manage')
  @ApiOperation({ summary: 'Update support ticket' })
  @HttpCode(HttpStatus.OK)
  async updateTicket(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: UpdatePlatformAdminDto) {
    const result = await this.service.updateTicket(id, dto);
    return { status: 'success', message: 'Support ticket updated', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('tenants')
  @Roles(...PLATFORM_ROLES)
  @Permissions('tenant.view', 'support.view')
  @ApiOperation({ summary: 'List tenants' })
  @HttpCode(HttpStatus.OK)
  async listTenants(@Query(ValidationPipe) query: ListQueryDto) {
    const result = await this.service.listTenants(query || {});
    return {
      status: 'success', message: 'Tenants retrieved', data: result,
      meta: { timestamp: new Date().toISOString(), pagination: { page: result.page, limit: result.limit, totalItems: result.total, totalPages: result.totalPages } },
    };
  }

  @Get('tenants/:id')
  @Roles(...PLATFORM_ROLES)
  @Permissions('tenant.view', 'support.view')
  @ApiOperation({ summary: 'Get tenant' })
  @HttpCode(HttpStatus.OK)
  async getTenant(@Param('id', ParseUUIDPipe) id: string) {
    const result = await this.service.getTenant(id);
    return { status: 'success', message: 'Tenant retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post('tenants/:id/suspend')
  @Roles(BusinessRole.PLATFORM_ADMIN, BusinessRole.SUPPORT_AGENT)
  @Permissions('support.suspend', 'support.manage')
  @ApiOperation({ summary: 'Suspend tenant' })
  @ApiBody({ schema: { type: 'object', properties: { reason: { type: 'string' } }, example: { reason: 'Non-payment' } }, required: false })
  @HttpCode(HttpStatus.OK)
  async suspendTenant(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: any) {
    const result = await this.service.suspendTenant(id, dto);
    return { status: 'success', message: 'Tenant suspended', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post('tenants/:id/activate')
  @Roles(BusinessRole.PLATFORM_ADMIN, BusinessRole.SUPPORT_AGENT)
  @Permissions('support.manage')
  @ApiOperation({ summary: 'Activate tenant' })
  @ApiBody({ schema: { type: 'object', properties: { notes: { type: 'string' } }, example: { notes: 'Reactivated' } }, required: false })
  @HttpCode(HttpStatus.OK)
  async activateTenant(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: any) {
    const result = await this.service.activateTenant(id, dto);
    return { status: 'success', message: 'Tenant activated', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('stats')
  @Roles(...PLATFORM_ROLES)
  @Permissions('support.view', 'tenant.view')
  @ApiOperation({ summary: 'Platform stats' })
  @HttpCode(HttpStatus.OK)
  async platformStats(@Query(ValidationPipe) query: ListQueryDto) {
    const result = await this.service.platformStats(query || {});
    return { status: 'success', message: 'Platform stats retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('users')
  @Roles(...PLATFORM_ROLES)
  @Permissions('tenant.view', 'support.view')
  @ApiOperation({ summary: 'List platform users' })
  @ApiOkResponse({ description: 'Paginated user list with safe profile fields only' })
  async listUsers(@Query(ValidationPipe) query: ListQueryDto) {
    const result = await this.service.listUsers(query || {});
    return {
      status: 'success', message: 'Users retrieved', data: result,
      meta: { timestamp: new Date().toISOString(), pagination: { page: result.page, limit: result.limit, totalItems: result.total, totalPages: result.totalPages } },
    };
  }

  @Get('analytics')
  @Roles(...PLATFORM_ROLES)
  @Permissions('tenant.view', 'support.view')
  @ApiOperation({ summary: 'Get platform analytics' })
  @ApiOkResponse({ description: 'Tenant, user, and support-ticket analytics' })
  async analytics() {
    const result = await this.service.analytics();
    return { status: 'success', message: 'Platform analytics retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('categories')
  @Roles(...PLATFORM_ROLES)
  @Permissions('tenant.view', 'support.view')
  @ApiOperation({ summary: 'List product categories across tenants' })
  @HttpCode(HttpStatus.OK)
  async listCategories(@Query(ValidationPipe) query: ListQueryDto) {
    const result = await this.service.listCategories(query || {});
    return { status: 'success', message: 'Categories retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post('categories')
  @Roles(BusinessRole.PLATFORM_ADMIN)
  @Permissions('support.manage')
  @ApiOperation({ summary: 'Create a product category' })
  @HttpCode(HttpStatus.CREATED)
  async createCategory(@Body(ValidationPipe) dto: any) {
    const result = await this.service.createCategory(dto);
    return { status: 'success', message: 'Category created', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Put('categories/:id')
  @Roles(BusinessRole.PLATFORM_ADMIN)
  @Permissions('support.manage')
  @ApiOperation({ summary: 'Update a product category' })
  @HttpCode(HttpStatus.OK)
  async updateCategory(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: any) {
    const result = await this.service.updateCategory(id, dto);
    return { status: 'success', message: 'Category updated', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Delete('categories/:id')
  @Roles(BusinessRole.PLATFORM_ADMIN)
  @Permissions('support.manage')
  @ApiOperation({ summary: 'Delete a product category' })
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteCategory(@Param('id', ParseUUIDPipe) id: string) {
    await this.service.deleteCategory(id);
    return { status: 'success', message: 'Category deleted', meta: { timestamp: new Date().toISOString() } };
  }

  @Get(':id')
  @Roles(...PLATFORM_ROLES)
  @Permissions('support.view')
  @ApiOperation({ summary: 'Get support ticket by id' })
  @ApiOkResponse({ description: 'Found' })
  @ApiNotFoundResponse({ description: 'Not found' })
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    const result = await this.service.findOne(id);
    return { status: 'success', message: 'Support ticket retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Delete(':id')
  @Roles(BusinessRole.PLATFORM_ADMIN)
  @Permissions('support.manage')
  @ApiOperation({ summary: 'Delete support ticket' })
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.service.remove(id);
    return { status: 'success', message: 'Support ticket deleted', meta: { timestamp: new Date().toISOString() } };
  }
}
