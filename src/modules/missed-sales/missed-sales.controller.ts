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
import { MissedSalesService } from './missed-sales.service';
import { CreateMissedSalesDto, UpdateMissedSalesDto } from './missed-sales.dto';

@ApiTags('Missed sales')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
@Controller('missed-sales')
export class MissedSalesController {
  constructor(private readonly service: MissedSalesService) {}

  @Post()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('missedSales.match')
  @ApiOperation({ summary: 'Create a new missed sales' })
  @ApiCreatedResponse({ description: 'Missed sales created successfully' })
  @HttpCode(HttpStatus.CREATED)
  async create(@Body(ValidationPipe) dto: CreateMissedSalesDto) {
    const result = await this.service.create(dto);
    return { status: 'success', message: 'Missed sales created successfully', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR)
  @Permissions('missedSales.view')
  @ApiOperation({ summary: 'List missed saless' })
  @ApiOkResponse({ description: 'Paginated list of missed saless' })
  async list(@Query(ValidationPipe) query: any) {
    const result = await this.service.findAll(query);
    return { status: 'success', message: 'Missed saless retrieved successfully', data: result, meta: { timestamp: new Date().toISOString(), pagination: { page: result.page, limit: result.limit, totalItems: result.total, totalPages: result.totalPages } } };
  }

  @Get('stats')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR)
  @Permissions('missedSales.view')
  @ApiOperation({ summary: 'Missed sales statistics' })
  @ApiOkResponse({ description: 'Missed sales stats' })
  async stats() {
    const result = await this.service.stats();
    return { status: 'success', message: 'Missed sales stats retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR)
  @Permissions('missedSales.view')
  @ApiOperation({ summary: 'Get missed sales by id' })
  @ApiOkResponse({ description: 'Missed sales found' })
  @ApiNotFoundResponse({ description: 'Missed sales not found' })
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    const result = await this.service.findOne(id);
    return { status: 'success', message: 'Missed sales retrieved successfully', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Put(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('missedSales.match')
  @ApiOperation({ summary: 'Update missed sales' })
  @ApiOkResponse({ description: 'Missed sales updated successfully' })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: UpdateMissedSalesDto) {
    const result = await this.service.update(id, dto);
    return { status: 'success', message: 'Missed sales updated successfully', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Delete(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('missedSales.match')
  @ApiOperation({ summary: 'Delete missed sales' })
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.service.remove(id);
    return { status: 'success', message: 'Missed sales deleted successfully', meta: { timestamp: new Date().toISOString() } };
  }
}
