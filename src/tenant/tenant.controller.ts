import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  UseInterceptors,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
  UseFilters,
  ForbiddenException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiOkResponse, ApiCreatedResponse, ApiNotFoundResponse, ApiForbiddenResponse } from '@nestjs/swagger';
import { PermissionsGuard } from '../core/permissions/permissions.guard';
import { Permissions, Roles } from '../common/decorators/roles.decorator';
import { BusinessRole, BUSINESS_ROLES } from '../core/roles/roles.enum';
import { TenantService } from './tenant.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { TeamService } from '../modules/team/team.service';
import { RequestIdInterceptor } from '../common/interceptors/request-id.interceptor';
import { TransformInterceptor } from '../common/guards/transform.interceptor';
import { AllExceptionsFilter } from '../common/filters/all-exceptions.filter';
import { ValidationPipe } from '@nestjs/common';
import { TenantCreateDto, TenantUpdateDto, BranchCreateDto, BranchUpdateDto, InviteUserDto, UpdateUserRoleDto } from './dto/tenant.dto';
import { ApiResponseDto } from '../common/dto/api-response.dto';

interface AuthUser {
  userId: string;
  tenantId?: string;
  branchId?: string;
  roles?: BusinessRole[];
}

@ApiTags('Tenants')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
@Controller('tenants')
export class TenantController {
  constructor(
    private tenantService: TenantService,
    private teamService: TeamService,
  ) {}

  /**
   * Multi-tenant isolation: an authenticated user may only reach their own
   * business unless they are a platform admin.
   */
  private assertTenantScope(user: any, tenantId: string): void {
    if (!user) throw new ForbiddenException('Authentication required');
    const isPlatformAdmin = Array.isArray(user.roles) && user.roles.includes(BusinessRole.PLATFORM_ADMIN);
    if (!isPlatformAdmin && user.tenantId !== tenantId) {
      throw new ForbiddenException('You do not have access to this business');
    }
  }

  // ─── Tenant CRUD ──────────────────────────────────────────────────────

  @Get()
  @Roles(BusinessRole.PLATFORM_ADMIN, BusinessRole.SUPPORT_AGENT, BusinessRole.BILLING_ADMIN)
  @Permissions('tenant.view')
  @ApiOperation({ summary: 'List all tenants' })
  @ApiOkResponse({ description: 'Paginated list of tenants' })
  async list(@Query(ValidationPipe) query: { page?: number; limit?: number; status?: string; plan?: string }) {
    const result = await this.tenantService.list({
      page: query.page || 1,
      limit: query.limit || 20,
      status: query.status,
      plan: query.plan,
    });

    return {
      status: 'success' as const,
      message: 'Tenants retrieved',
      data: result.tenants,
      meta: {
        requestId: (query as any).requestId,
        timestamp: new Date().toISOString(),
        pagination: {
          page: result.page,
          limit: result.limit,
          totalItems: result.total,
          totalPages: Math.ceil(result.total / result.limit),
        },
      },
    };
  }

  @Get('counts')
  @Roles(BusinessRole.PLATFORM_ADMIN, BusinessRole.BILLING_ADMIN)
  @Permissions('tenant.view')
  @ApiOperation({ summary: 'Get tenant counts by status' })
  @ApiOkResponse({ description: 'Tenant counts' })
  async counts(@Query('status') status?: string) {
    const counts = await this.tenantService.getTenantCountByStatus(status);

    return {
      status: 'success' as const,
      message: 'Counts retrieved',
      data: counts,
    };
  }

  @Get(':id')
  @Roles(...BUSINESS_ROLES, BusinessRole.PLATFORM_ADMIN, BusinessRole.SUPPORT_AGENT)
  @Permissions('tenant.view')
  @ApiOperation({ summary: 'Get tenant by ID' })
  @ApiOkResponse({ description: 'Tenant details' })
  @ApiNotFoundResponse({ description: 'Tenant not found' })
  async getById(@Param('id', ParseUUIDPipe) id: string) {
    const tenant = await this.tenantService.findByIdWithRelations(id);

    if (!tenant) {
      return {
        status: 'error' as const,
        message: 'Tenant not found',
        meta: { requestId: (TenantController as any).requestId, timestamp: new Date().toISOString() },
      };
    }

    return {
      status: 'success' as const,
      message: 'Tenant retrieved',
      data: tenant,
    };
  }

  @Get('slug/:slug')
  @Roles(BusinessRole.PLATFORM_ADMIN, BusinessRole.SUPPORT_AGENT)
  @Permissions('tenant.view')
  @ApiOperation({ summary: 'Get tenant by slug' })
  @ApiOkResponse({ description: 'Tenant details' })
  @ApiNotFoundResponse({ description: 'Tenant not found' })
  async getBySlug(@Param('slug') slug: string) {
    const tenant = await this.tenantService.findBySlug(slug);

    if (!tenant) {
      return {
        status: 'error' as const,
        message: 'Tenant not found',
        meta: { requestId: (TenantController as any).requestId, timestamp: new Date().toISOString() },
      };
    }

    return {
      status: 'success' as const,
      message: 'Tenant retrieved',
      data: tenant,
    };
  }

  @Post()
  @Roles(...BUSINESS_ROLES, BusinessRole.PLATFORM_ADMIN)
  @Permissions('tenant.manage')
  @ApiOperation({ summary: 'Create a new tenant' })
  @ApiCreatedResponse({ description: 'Tenant created' })
  @HttpCode(HttpStatus.CREATED)
  async create(@Body(ValidationPipe) dto: TenantCreateDto) {
    const tenant = await this.tenantService.create(dto);

    return {
      status: 'success' as const,
      message: 'Tenant created successfully',
      data: tenant,
      meta: { requestId: (TenantController as any).requestId, timestamp: new Date().toISOString() },
    };
  }

  @Put(':id')
  @Roles(BusinessRole.PLATFORM_ADMIN)
  @Permissions('tenant.manage')
  @ApiOperation({ summary: 'Update tenant' })
  @ApiOkResponse({ description: 'Tenant updated' })
  @ApiNotFoundResponse({ description: 'Tenant not found' })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: TenantUpdateDto) {
    const tenant = await this.tenantService.update(id, dto);

    return {
      status: 'success' as const,
      message: 'Tenant updated successfully',
      data: tenant,
    };
  }

  @Post(':id/suspend')
  @Roles(BusinessRole.PLATFORM_ADMIN)
  @Permissions('tenant.manage')
  @ApiOperation({ summary: 'Suspend tenant' })
  @ApiOkResponse({ description: 'Tenant suspended' })
  @ApiNotFoundResponse({ description: 'Tenant not found' })
  async suspend(@Param('id', ParseUUIDPipe) id: string) {
    const tenant = await this.tenantService.suspend(id);

    return {
      status: 'success' as const,
      message: 'Tenant suspended successfully',
      data: tenant,
    };
  }

  @Post(':id/activate')
  @Roles(BusinessRole.PLATFORM_ADMIN)
  @Permissions('tenant.manage')
  @ApiOperation({ summary: 'Activate tenant' })
  @ApiOkResponse({ description: 'Tenant activated' })
  @ApiNotFoundResponse({ description: 'Tenant not found' })
  async activate(@Param('id', ParseUUIDPipe) id: string) {
    const tenant = await this.tenantService.activate(id);

    return {
      status: 'success' as const,
      message: 'Tenant activated successfully',
      data: tenant,
    };
  }

  // ─── Branch Operations ─────────────────────────────────────────────────

  @Get(':id/branches')
  // Every member of the business needs the outlet list: the workspace sidebar
  // shows it, and POS is scoped to the selected outlet. assertTenantScope()
  // below already keeps callers inside their own tenant, and 'dashboard.view'
  // is the one permission every business role holds.
  @Roles(...BUSINESS_ROLES, BusinessRole.PLATFORM_ADMIN)
  @Permissions('dashboard.view')
  @ApiOperation({ summary: 'List branches for a tenant' })
  @ApiOkResponse({ description: 'List of branches' })
  async listBranches(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: any) {
    this.assertTenantScope(user, id);
    const branches = await this.tenantService.listBranches(id);

    return {
      status: 'success' as const,
      message: 'Branches retrieved',
      data: branches,
    };
  }

  @Post(':id/branches')
  @Roles(BusinessRole.PLATFORM_ADMIN, BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('tenant.branches')
  @ApiOperation({ summary: 'Create a branch for a tenant' })
  @ApiCreatedResponse({ description: 'Branch created' })
  @HttpCode(HttpStatus.CREATED)
  async createBranch(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: BranchCreateDto, @CurrentUser() user: any) {
    this.assertTenantScope(user, id);
    const branch = await this.tenantService.createBranch(id, dto);

    return {
      status: 'success' as const,
      message: 'Branch created successfully',
      data: branch,
    };
  }

  @Put('branches/:branchId')
  @Roles(BusinessRole.PLATFORM_ADMIN, BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('tenant.branches')
  @ApiOperation({ summary: 'Update a branch' })
  @ApiOkResponse({ description: 'Branch updated' })
  @ApiNotFoundResponse({ description: 'Branch not found' })
  async updateBranch(@Param('branchId', ParseUUIDPipe) branchId: string, @Body(ValidationPipe) dto: BranchUpdateDto, @CurrentUser() user: any) {
    const existing = await this.tenantService.findBranchById(branchId);
    if (!existing) throw new ForbiddenException('Branch not found');
    this.assertTenantScope(user, existing.tenantId);
    const branch = await this.tenantService.updateBranch(branchId, dto as any);

    return {
      status: 'success' as const,
      message: 'Branch updated successfully',
      data: branch,
    };
  }

  @Delete('branches/:branchId')
  @Roles(BusinessRole.PLATFORM_ADMIN, BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('tenant.branches')
  @ApiOperation({ summary: 'Delete a branch' })
  @ApiOkResponse({ description: 'Branch deleted' })
  @ApiNotFoundResponse({ description: 'Branch not found' })
  @HttpCode(HttpStatus.OK)
  async deleteBranch(@Param('branchId', ParseUUIDPipe) branchId: string, @CurrentUser() user: any) {
    const existing = await this.tenantService.findBranchById(branchId);
    if (!existing) throw new ForbiddenException('Branch not found');
    this.assertTenantScope(user, existing.tenantId);
    await this.tenantService.deleteBranch(branchId);

    return {
      status: 'success' as const,
      message: 'Branch deleted successfully',
    };
  }

  // ─── User/Employee Management ──────────────────────────────────────────

  @Post(':id/invite')
  @Roles(BusinessRole.PLATFORM_ADMIN, BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('team.manage', 'team.invite')
  @ApiOperation({ summary: 'Invite a user to a tenant' })
  @ApiCreatedResponse({ description: 'Invitation sent' })
  @HttpCode(HttpStatus.CREATED)
  async inviteUser(@Param('id', ParseUUIDPipe) tenantId: string, @Body(ValidationPipe) dto: InviteUserDto, @CurrentUser() user: any) {
    this.assertTenantScope(user, tenantId);
    const result = await this.teamService.invite(
      { ...dto, branchIds: (dto as any).branchIds || ((dto as any).outlet ? [(dto as any).outlet] : undefined) },
      tenantId,
      (dto as any).outlet,
      user?.userId,
      user,
    );
    return {
      status: 'success' as const,
      message: 'Invitation sent successfully',
      data: {
        id: result.record.id,
        email: result.record.email,
        firstName: result.record.firstName,
        lastName: result.record.lastName,
        role: result.record.roles?.[0],
        outlet: dto.outlet,
        outletAccess: dto.outletAccess,
        temporaryPassword: result.temporaryPassword,
      },
      meta: { timestamp: new Date().toISOString() },
    };
  }

  @Put('users/:userId/role')
  @Roles(BusinessRole.PLATFORM_ADMIN, BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('team.roles', 'team.permissions')
  @ApiOperation({ summary: 'Update user role and permissions' })
  @ApiOkResponse({ description: 'Role updated' })
  @ApiNotFoundResponse({ description: 'User not found' })
  async updateUserRole(@Param('userId', ParseUUIDPipe) userId: string, @Body(ValidationPipe) dto: UpdateUserRoleDto, @CurrentUser() user: any) {
    const result = await this.teamService.updateRole(userId, dto, user?.tenantId, user);
    return {
      status: 'success' as const,
      message: 'User role updated successfully',
      data: {
        userId,
        role: result.record.roles?.[0],
        outlet: dto.outlet,
        outletAccess: dto.outletAccess,
      },
    };
  }

  // ─── Audit Logs ────────────────────────────────────────────────────────

  @Get(':id/audit-logs')
  @Roles(BusinessRole.PLATFORM_ADMIN, BusinessRole.AUDITOR)
  @Permissions('audit.logs.view')
  @ApiOperation({ summary: 'Get audit logs for a tenant' })
  @ApiOkResponse({ description: 'Audit logs with pagination' })
  async getAuditLogs(@Param('id', ParseUUIDPipe) tenantId: string, @Query() query: { page?: number; limit?: number; action?: string; userId?: string }) {
    const result = await this.tenantService.getAuditLogs(tenantId, {
      page: query.page || 1,
      limit: query.limit || 50,
      action: query.action,
      userId: query.userId,
    });

    return {
      status: 'success' as const,
      message: 'Audit logs retrieved',
      data: result.logs,
      meta: {
        requestId: (TenantController as any).requestId,
        timestamp: new Date().toISOString(),
        pagination: {
          page: result.page,
          limit: result.limit,
          totalItems: result.total,
          totalPages: Math.ceil(result.total / result.limit),
        },
      },
    };
  }

  // ─── Notifications ─────────────────────────────────────────────────────

  @Get(':id/notifications')
  @Roles(...BUSINESS_ROLES, BusinessRole.PLATFORM_ADMIN, BusinessRole.SUPPORT_AGENT)
  @ApiOperation({ summary: 'Get notifications for a tenant' })
  @ApiOkResponse({ description: 'Notifications with pagination' })
  async getNotifications(
    @Param('id', ParseUUIDPipe) tenantId: string,
    @Query() query: { userId?: string; page?: number; limit?: number; unreadOnly?: boolean },
    @CurrentUser() user: AuthUser,
  ) {
    this.assertTenantScope(user, tenantId);
    const isPlatform = (user.roles || []).some((r: string) => ['platform_admin', 'support_agent'].includes(r));
    const notifications = await this.tenantService.getNotifications(
      isPlatform && query.userId ? query.userId : user.userId,
      tenantId,
      { page: query.page || 1, limit: query.limit || 20, unreadOnly: query.unreadOnly === true },
    );

    return {
      status: 'success' as const,
      message: 'Notifications retrieved',
      data: notifications.notifications,
      meta: {
        requestId: (TenantController as any).requestId,
        timestamp: new Date().toISOString(),
        pagination: {
          page: notifications.page,
          limit: notifications.limit,
          totalItems: notifications.total,
          totalPages: Math.ceil(notifications.total / notifications.limit),
        },
      },
    };
  }

  @Get(':id/notifications/unread-count')
  @Roles(...BUSINESS_ROLES, BusinessRole.PLATFORM_ADMIN, BusinessRole.SUPPORT_AGENT)
  @ApiOperation({ summary: 'Get unread notification count for a user' })
  @ApiOkResponse({ description: 'Unread count' })
  async getUnreadCount(@Param('id', ParseUUIDPipe) tenantId: string, @Query('userId') userId: string, @CurrentUser() user: AuthUser) {
    this.assertTenantScope(user, tenantId);
    const isPlatform = (user.roles || []).some((r: string) => ['platform_admin', 'support_agent'].includes(r));
    const count = await this.tenantService.getUnreadCount(isPlatform && userId ? userId : user.userId, tenantId);

    return {
      status: 'success' as const,
      message: 'Unread count retrieved',
      data: { count },
    };
  }

  @Post(':id/notifications/:notificationId/read')
  @Roles(...BUSINESS_ROLES, BusinessRole.PLATFORM_ADMIN, BusinessRole.SUPPORT_AGENT)
  @ApiOperation({ summary: 'Mark notification as read' })
  @ApiOkResponse({ description: 'Notification marked as read' })
  @HttpCode(HttpStatus.OK)
  async markAsRead(@Param('id', ParseUUIDPipe) tenantId: string, @Param('notificationId', ParseUUIDPipe) notificationId: string) {
    await this.tenantService.markAsRead(notificationId);

    return {
      status: 'success' as const,
      message: 'Notification marked as read',
    };
  }

  @Post(':id/notifications/read-all')
  @Roles(...BUSINESS_ROLES, BusinessRole.PLATFORM_ADMIN, BusinessRole.SUPPORT_AGENT)
  @ApiOperation({ summary: 'Mark all notifications as read for a user' })
  @ApiOkResponse({ description: 'All notifications marked as read' })
  @HttpCode(HttpStatus.OK)
  async markAllAsRead(@Param('id', ParseUUIDPipe) tenantId: string, @Query('userId') userId: string) {
    await this.tenantService.markAllAsRead(userId, tenantId);

    return {
      status: 'success' as const,
      message: 'All notifications marked as read',
    };
  }
}
