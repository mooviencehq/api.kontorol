import {
  Controller, Get, Put, Delete, Body, Param, Query,
  UseInterceptors, UseFilters, HttpCode, HttpStatus, ParseUUIDPipe, ValidationPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiOkResponse } from '@nestjs/swagger';
import { Roles, Permissions } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { BusinessRole } from '../../core/roles/roles.enum';
import { RequestIdInterceptor } from '../../common/interceptors/request-id.interceptor';
import { TransformInterceptor } from '../../common/guards/transform.interceptor';
import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { SettingsService } from './settings.service';
import { UpdateSettingsDto } from './settings.dto';

interface AuthUser { userId: string; tenantId?: string; branchId?: string; }

@ApiTags('Settings')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
@Controller('settings')
export class SettingsController {
  constructor(private readonly service: SettingsService) {}

  @Get()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR)
  @Permissions('settings.view')
  @ApiOperation({ summary: 'Get business settings' })
  @ApiOkResponse({ description: 'Settings' })
  async getSettings(@CurrentUser() user: AuthUser) {
    const result = await this.service.getSettings(user.tenantId, user.branchId);
    return { status: 'success', message: 'Settings retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Put()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('settings.edit')
  @ApiOperation({ summary: 'Update business settings' })
  @ApiOkResponse({ description: 'Settings updated' })
  @HttpCode(HttpStatus.OK)
  async updateSettings(@Body(ValidationPipe) dto: UpdateSettingsDto, @CurrentUser() user: AuthUser) {
    const result = await this.service.updateSettings(dto, user.tenantId, user.branchId);
    return { status: 'success', message: 'Settings updated', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Delete(':id')
  @Roles(BusinessRole.BUSINESS_OWNER)
  @Permissions('settings.edit')
  @ApiOperation({ summary: 'Delete a settings record' })
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.service.remove(id, user.tenantId);
    return { status: 'success', message: 'Settings deleted', meta: { timestamp: new Date().toISOString() } };
  }
}
