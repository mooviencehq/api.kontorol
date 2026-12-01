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
import { SuppliersService } from './suppliers.service';
import { CreateSuppliersDto, UpdateSuppliersDto } from './suppliers.dto';

@ApiTags('Suppliers')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly service: SuppliersService) {}

  @Post()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('suppliers.create')
  @ApiOperation({ summary: 'Create a new suppliers' })
  @ApiCreatedResponse({ description: 'Suppliers created successfully' })
  @HttpCode(HttpStatus.CREATED)
  async create(@Body(ValidationPipe) dto: CreateSuppliersDto) {
    const result = await this.service.create(dto);
    return { status: 'success', message: 'Suppliers created successfully', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR)
  @Permissions('suppliers.view')
  @ApiOperation({ summary: 'List supplierss' })
  @ApiOkResponse({ description: 'Paginated list of supplierss' })
  async list(@Query(ValidationPipe) query: any) {
    const result = await this.service.findAll(query);
    return { status: 'success', message: 'Supplierss retrieved successfully', data: result, meta: { timestamp: new Date().toISOString(), pagination: { page: result.page, limit: result.limit, totalItems: result.total, totalPages: result.totalPages } } };
  }

  @Get('stats')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR)
  @Permissions('suppliers.view')
  @ApiOperation({ summary: 'Suppliers statistics' })
  @ApiOkResponse({ description: 'Suppliers stats' })
  async stats() {
    const result = await this.service.stats();
    return { status: 'success', message: 'Suppliers stats retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR)
  @Permissions('suppliers.view')
  @ApiOperation({ summary: 'Get suppliers by id' })
  @ApiOkResponse({ description: 'Suppliers found' })
  @ApiNotFoundResponse({ description: 'Suppliers not found' })
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    const result = await this.service.findOne(id);
    return { status: 'success', message: 'Suppliers retrieved successfully', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Put(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('suppliers.edit')
  @ApiOperation({ summary: 'Update suppliers' })
  @ApiOkResponse({ description: 'Suppliers updated successfully' })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: UpdateSuppliersDto) {
    const result = await this.service.update(id, dto);
    return { status: 'success', message: 'Suppliers updated successfully', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Delete(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('suppliers.delete')
  @ApiOperation({ summary: 'Delete suppliers' })
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.service.remove(id);
    return { status: 'success', message: 'Suppliers deleted successfully', meta: { timestamp: new Date().toISOString() } };
  }
}
