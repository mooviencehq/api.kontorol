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
import { TeamService } from './team.service';
import { CreateTeamDto, UpdateOutletsDto, UpdatePermissionsDto, UpdateTeamDto } from './team.dto';

interface AuthUser {
  userId: string;
  tenantId?: string;
  branchId?: string;
  activeBranchId?: string;
  roles?: BusinessRole[];
  permissions?: string[];
  outletIds?: string[] | null;
  outletRestricted?: boolean;
}

@ApiTags('Team & access')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
@Controller('team')
export class TeamController {
  constructor(private readonly service: TeamService) {}

  @Post()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('team.manage', 'team.invite')
  @ApiOperation({ summary: 'Create a team member' })
  @ApiCreatedResponse({ description: 'Created' })
  @HttpCode(HttpStatus.CREATED)
  async create(@Body(ValidationPipe) dto: CreateTeamDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.create(dto, user.tenantId, user.activeBranchId || user.branchId, user);
    return { status: 'success', message: 'Team member created', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR, BusinessRole.ACCOUNTANT, BusinessRole.PROCUREMENT_OFFICER)
  @Permissions('team.view', 'team.manage')
  @ApiOperation({ summary: 'List team members' })
  @ApiOkResponse({ description: 'List' })
  async list(@Query(ValidationPipe) query: ListQueryDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.findAll(query, user.tenantId, user);
    return {
      status: 'success', message: 'Team members retrieved', data: result,
      meta: { timestamp: new Date().toISOString(), pagination: { page: result.page, limit: result.limit, totalItems: result.total, totalPages: result.totalPages } },
    };
  }

  @Post('invite')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('team.invite')
  @ApiOperation({ summary: 'Invite team member' })
  @HttpCode(HttpStatus.OK)
  async invite(@Body(ValidationPipe) dto: CreateTeamDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.invite(dto, user.tenantId, user.activeBranchId || user.branchId, user.userId, user);
    return { status: 'success', message: 'Team member invited', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Put(':id/role')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('team.roles')
  @ApiOperation({ summary: 'Update member role' })
  @ApiBody({ schema: { type: 'object', properties: { role: { type: 'string' }, roles: { type: 'array', items: { type: 'string' } } }, example: { role: 'cashier' } }, required: false })
  @HttpCode(HttpStatus.OK)
  async updateRole(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: any, @CurrentUser() user: AuthUser) {
    const result = await this.service.updateRole(id, dto, user.tenantId, user);
    return { status: 'success', message: 'Member role updated', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post(':id/suspend')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('team.suspend')
  @ApiOperation({ summary: 'Suspend member' })
  @ApiBody({ schema: { type: 'object', properties: { reason: { type: 'string' } }, example: { reason: 'Policy violation' } }, required: false })
  @HttpCode(HttpStatus.OK)
  async suspend(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: any, @CurrentUser() user: AuthUser) {
    const result = await this.service.suspend(id, user.tenantId, user);
    return { status: 'success', message: 'Member suspended', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Post(':id/reactivate')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('team.reactivate')
  @ApiOperation({ summary: 'Reactivate member' })
  @ApiBody({ schema: { type: 'object', properties: { reason: { type: 'string' } }, example: { reason: 'Reinstated' } }, required: false })
  @HttpCode(HttpStatus.OK)
  async reactivate(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: any, @CurrentUser() user: AuthUser) {
    const result = await this.service.reactivate(id, user.tenantId, user);
    return { status: 'success', message: 'Member reactivated', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR)
  @Permissions('team.view', 'team.manage')
  @ApiOperation({ summary: 'Get by id' })
  @ApiOkResponse({ description: 'Found' })
  @ApiNotFoundResponse({ description: 'Not found' })
  async findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const result = await this.service.findOne(id, user.tenantId, user);
    return { status: 'success', message: 'Team member retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Put(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('team.manage', 'team.roles')
  @ApiOperation({ summary: 'Update' })
  @ApiOkResponse({ description: 'Updated' })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: UpdateTeamDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.update(id, dto, user.tenantId, user);
    return { status: 'success', message: 'Team member updated', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Delete(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('team.manage')
  @ApiOperation({ summary: 'Delete' })
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.service.remove(id, user.tenantId, user);
    return { status: 'success', message: 'Team member deleted', meta: { timestamp: new Date().toISOString() } };
  }

  @Get(':id/outlets')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('team.outlets', 'team.manage')
  @ApiOperation({ summary: 'Get member outlet assignments' })
  async getOutlets(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const result = await this.service.getOutlets(id, user.tenantId, user);
    return { status: 'success', message: 'Outlet assignments retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Put(':id/outlets')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('team.outlets', 'team.manage')
  @ApiOperation({ summary: 'Replace member outlet assignments' })
  async updateOutlets(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(ValidationPipe) dto: UpdateOutletsDto,
    @CurrentUser() user: AuthUser,
  ) {
    const result = await this.service.replaceOutlets(id, dto.branchIds, user.tenantId, user);
    return { status: 'success', message: 'Outlet assignments updated', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get(':id/permissions')
  @Roles(BusinessRole.BUSINESS_OWNER)
  @Permissions('team.permissions')
  @ApiOperation({ summary: 'Get member permission overrides' })
  async getPermissions(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    const result = await this.service.getPermissions(id, user.tenantId, user);
    return { status: 'success', message: 'Permissions retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Put(':id/permissions')
  @Roles(BusinessRole.BUSINESS_OWNER)
  @Permissions('team.permissions')
  @ApiOperation({ summary: 'Replace member permission overrides within role bounds' })
  async updatePermissions(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(ValidationPipe) dto: UpdatePermissionsDto,
    @CurrentUser() user: AuthUser,
  ) {
    const result = await this.service.replacePermissions(id, dto.permissions, user.tenantId, user);
    return { status: 'success', message: 'Permission overrides updated', data: result, meta: { timestamp: new Date().toISOString() } };
  }
}
