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
import { OnlineStoreService } from './online-store.service';
import { CreateOnlineStoreDto, UpdateOnlineStoreDto } from './online-store.dto';

@ApiTags('Online store')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
@Controller('online-store')
export class OnlineStoreController {
  constructor(private readonly service: OnlineStoreService) {}

  @Post()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('onlineStore.manage')
  @ApiOperation({ summary: 'Create a new online store' })
  @ApiCreatedResponse({ description: 'Online store created successfully' })
  @HttpCode(HttpStatus.CREATED)
  async create(@Body(ValidationPipe) dto: CreateOnlineStoreDto) {
    const result = await this.service.create(dto);
    return { status: 'success', message: 'Online store created successfully', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR)
  @Permissions('onlineStore.manage')
  @ApiOperation({ summary: 'List online stores' })
  @ApiOkResponse({ description: 'Paginated list of online stores' })
  async list(@Query(ValidationPipe) query: any) {
    const result = await this.service.findAll(query);
    return { status: 'success', message: 'Online stores retrieved successfully', data: result, meta: { timestamp: new Date().toISOString(), pagination: { page: result.page, limit: result.limit, totalItems: result.total, totalPages: result.totalPages } } };
  }

  @Get('stats')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR)
  @Permissions('onlineStore.manage')
  @ApiOperation({ summary: 'Online store statistics' })
  @ApiOkResponse({ description: 'Online store stats' })
  async stats() {
    const result = await this.service.stats();
    return { status: 'success', message: 'Online store stats retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR)
  @Permissions('onlineStore.manage')
  @ApiOperation({ summary: 'Get online store by id' })
  @ApiOkResponse({ description: 'Online store found' })
  @ApiNotFoundResponse({ description: 'Online store not found' })
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    const result = await this.service.findOne(id);
    return { status: 'success', message: 'Online store retrieved successfully', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Put(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('onlineStore.manage')
  @ApiOperation({ summary: 'Update online store' })
  @ApiOkResponse({ description: 'Online store updated successfully' })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: UpdateOnlineStoreDto) {
    const result = await this.service.update(id, dto);
    return { status: 'success', message: 'Online store updated successfully', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Delete(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('onlineStore.manage')
  @ApiOperation({ summary: 'Delete online store' })
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.service.remove(id);
    return { status: 'success', message: 'Online store deleted successfully', meta: { timestamp: new Date().toISOString() } };
  }
}
