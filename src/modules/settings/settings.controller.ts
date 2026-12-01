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
  UseFilters,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiOkResponse, ApiCreatedResponse, ApiNotFoundResponse } from '@nestjs/swagger';
import { Roles, Permissions } from '../../common/decorators/roles.decorator';
import { BusinessRole } from '../../core/roles/roles.enum';
import { RequestIdInterceptor } from '../../common/interceptors/request-id.interceptor';
import { TransformInterceptor } from '../../common/guards/transform.interceptor';
import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { ValidationPipe } from '@nestjs/common';
import { SettingsService } from './settings.service';
import { CreateSettingsDto, UpdateSettingsDto } from './settings.dto';

@ApiTags('Settings')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
@Controller('settings')
export class SettingsController {
  constructor(private readonly service: SettingsService) {}

  @Post()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('settings.edit')
  @ApiOperation({ summary: 'Create a new settings' })
  @ApiCreatedResponse({ description: 'Settings created successfully' })
  @HttpCode(HttpStatus.CREATED)
  async create(@Body(ValidationPipe) dto: CreateSettingsDto) {
    const result = await this.service.create(dto);
    return { status: 'success', message: 'Settings created successfully', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR)
  @Permissions('settings.view')
  @ApiOperation({ summary: 'List settingss' })
  @ApiOkResponse({ description: 'Paginated list of settingss' })
  async list(@Query(ValidationPipe) query: any) {
    const result = await this.service.findAll(query);
    return { status: 'success', message: 'Settingss retrieved successfully', data: result, meta: { timestamp: new Date().toISOString(), pagination: { page: result.page, limit: result.limit, totalItems: result.total, totalPages: result.totalPages } } };
  }

  @Get('stats')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR)
  @Permissions('settings.view')
  @ApiOperation({ summary: 'Settings statistics' })
  @ApiOkResponse({ description: 'Settings stats' })
  async stats() {
    const result = await this.service.stats();
    return { status: 'success', message: 'Settings stats retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR)
  @Permissions('settings.view')
  @ApiOperation({ summary: 'Get settings by id' })
  @ApiOkResponse({ description: 'Settings found' })
  @ApiNotFoundResponse({ description: 'Settings not found' })
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    const result = await this.service.findOne(id);
    return { status: 'success', message: 'Settings retrieved successfully', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Put(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('settings.edit')
  @ApiOperation({ summary: 'Update settings' })
  @ApiOkResponse({ description: 'Settings updated successfully' })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: UpdateSettingsDto) {
    const result = await this.service.update(id, dto);
    return { status: 'success', message: 'Settings updated successfully', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Delete(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('settings.edit')
  @ApiOperation({ summary: 'Delete settings' })
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.service.remove(id);
    return { status: 'success', message: 'Settings deleted successfully', meta: { timestamp: new Date().toISOString() } };
  }
}
