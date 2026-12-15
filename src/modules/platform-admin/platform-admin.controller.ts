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
import { BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLog } from '../../tenant/entities/tenant.entity';
import { WalletService } from '../finance/wallet.service';
import { PlatformConfigService, PLATFORM_SETTING_DEFINITIONS } from '../platform-config/platform-config.service';
import { CreatePlatformAdminDto, UpdatePlatformAdminDto } from './platform-admin.dto';

interface AuthUser { userId: string; tenantId?: string; branchId?: string; }

const PLATFORM_ROLES = [BusinessRole.PLATFORM_ADMIN, BusinessRole.SUPPORT_AGENT, BusinessRole.BILLING_ADMIN];

@ApiTags('Platform admin')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
@Controller('platform-admin')
export class PlatformAdminController {
  constructor(
    private readonly service: PlatformAdminService,
    private readonly wallet: WalletService,
    private readonly platformConfig: PlatformConfigService,
    @InjectRepository(AuditLog) private readonly auditRepo: Repository<AuditLog>,
  ) {}

  // ─── Wallet withdrawals (review and payout) ───────────────────────────

  @Get('withdrawals')
  @Roles(BusinessRole.PLATFORM_ADMIN, BusinessRole.BILLING_ADMIN)
  @ApiOperation({ summary: 'Withdrawal requests from all businesses' })
  async listWithdrawals(@Query() query: { status?: string; page?: number; limit?: number }) {
    const data = await this.wallet.listWithdrawalsForAdmin(query);
    return { status: 'success', message: 'Withdrawals retrieved', data };
  }

  @Put('withdrawals/:id/status')
  @Roles(BusinessRole.PLATFORM_ADMIN, BusinessRole.BILLING_ADMIN)
  @ApiOperation({ summary: 'Approve, reject or mark a withdrawal as paid' })
  @ApiBody({ schema: { type: 'object', properties: { status: { type: 'string', enum: ['approved', 'processing', 'paid', 'rejected'] }, note: { type: 'string' }, payoutReference: { type: 'string' } } } })
  async processWithdrawal(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { status: 'approved' | 'processing' | 'paid' | 'rejected'; note?: string; payoutReference?: string },
    @CurrentUser() user: AuthUser,
  ) {
    if (!['approved', 'processing', 'paid', 'rejected'].includes(body?.status)) {
      throw new BadRequestException('Status must be approved, processing, paid or rejected');
    }
    const data = await this.wallet.processWithdrawal(id, body, user.userId);
    await this.audit(user, 'WITHDRAWAL_' + body.status.toUpperCase(), 'wallet_withdrawal', id, data.tenantId, body);
    return { status: 'success', message: `Withdrawal ${body.status}`, data };
  }

  // ─── Platform settings ────────────────────────────────────────────────

  @Get('settings')
  @Roles(BusinessRole.PLATFORM_ADMIN, BusinessRole.BILLING_ADMIN)
  @ApiOperation({ summary: 'Platform settings (secrets masked)' })
  async getSettings() {
    return { status: 'success', message: 'Platform settings', data: await this.platformConfig.getAll() };
  }

  @Put('settings')
  @Roles(BusinessRole.PLATFORM_ADMIN)
  @ApiOperation({ summary: 'Update platform settings' })
  @ApiBody({ schema: { type: 'object', additionalProperties: { type: 'string' }, example: { PLATFORM_FEE_PERCENT: '1.5' } } })
  async updateSettings(@Body() body: Record<string, string | null>, @CurrentUser() user: AuthUser) {
    const known = new Set(PLATFORM_SETTING_DEFINITIONS.map((d) => d.key));
    const changed: string[] = [];
    for (const [key, value] of Object.entries(body || {})) {
      if (!known.has(key)) throw new BadRequestException(`Unknown setting ${key}`);
      // A masked secret coming back unchanged means "keep the current value".
      if (typeof value === 'string' && value.startsWith('••••')) continue;
      await this.platformConfig.set(key, value === null ? null : String(value).trim(), user.userId);
      changed.push(key);
    }
    await this.audit(user, 'PLATFORM_SETTINGS_UPDATED', 'platform_settings', undefined, undefined, { keys: changed });
    return { status: 'success', message: changed.length ? 'Settings saved' : 'No changes', data: await this.platformConfig.getAll() };
  }

  // ─── Audit log ────────────────────────────────────────────────────────

  @Get('audit-logs')
  @Roles(...PLATFORM_ROLES)
  @ApiOperation({ summary: 'Audit trail across all businesses' })
  async auditLogs(@Query() query: { page?: number; limit?: number; tenantId?: string; action?: string; search?: string }) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Number(query.limit) || 25);
    const qb = this.auditRepo.createQueryBuilder('a')
      .leftJoin('a.tenant', 't').addSelect(['t.id', 't.name'])
      .leftJoin('a.user', 'u').addSelect(['u.id', 'u.email', 'u.firstName', 'u.lastName'])
      .orderBy('a.createdAt', 'DESC').skip((page - 1) * limit).take(limit);
    if (query.tenantId) qb.andWhere('a.tenantId = :tenantId', { tenantId: query.tenantId });
    if (query.action) qb.andWhere('a.action = :action', { action: query.action });
    if (query.search) qb.andWhere('(a.description ILIKE :s OR a.action ILIKE :s OR u.email ILIKE :s)', { s: `%${query.search}%` });
    const [rows, total] = await qb.getManyAndCount();
    const items = rows.map((a: any) => ({
      id: a.id, action: a.action, entityType: a.entityType, entityId: a.entityId, description: a.description,
      success: a.success, ipAddress: a.ipAddress, userAgent: a.userAgent, errorMessage: a.errorMessage, changes: a.changes ?? a.metadata ?? null, createdAt: a.createdAt,
      tenantId: a.tenantId, businessName: a.tenant?.name ?? null,
      userId: a.userId, userEmail: a.user?.email ?? null,
      userName: a.user ? `${a.user.firstName || ''} ${a.user.lastName || ''}`.trim() : null,
    }));
    return { status: 'success', message: 'Audit logs', data: { items, total, page, limit } };
  }

  private async audit(user: AuthUser, action: string, entityType: string, entityId?: string, tenantId?: string, changes?: any) {
    await this.auditRepo.save(this.auditRepo.create({
      tenantId: tenantId || (null as any), userId: user.userId, action, entityType, entityId: entityId || (null as any),
      description: `${action.replace(/_/g, ' ').toLowerCase()} by platform staff`,
      changes: changes ? JSON.stringify(changes) : null, success: true,
    } as any)).catch(() => undefined);
  }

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
  async suspendTenant(@Param('id', ParseUUIDPipe) id: string, @Body() dto: any, @CurrentUser() user: AuthUser) {
    const result = await this.service.suspendTenant(id, dto);
    await this.audit(user, 'TENANT_SUSPENDED', 'tenant', id, id, { reason: dto?.reason });
    return { status: 'success', message: 'Tenant suspended', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post('tenants/:id/activate')
  @Roles(BusinessRole.PLATFORM_ADMIN, BusinessRole.SUPPORT_AGENT)
  @Permissions('support.manage')
  @ApiOperation({ summary: 'Activate tenant' })
  @ApiBody({ schema: { type: 'object', properties: { notes: { type: 'string' } }, example: { notes: 'Reactivated' } }, required: false })
  @HttpCode(HttpStatus.OK)
  async activateTenant(@Param('id', ParseUUIDPipe) id: string, @Body() dto: any, @CurrentUser() user: AuthUser) {
    const result = await this.service.activateTenant(id, dto);
    await this.audit(user, 'TENANT_ACTIVATED', 'tenant', id, id, { notes: dto?.notes });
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
