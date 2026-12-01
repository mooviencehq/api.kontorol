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
import { CustomersService } from './customers.service';
import { CreateCustomersDto, UpdateCustomersDto } from './customers.dto';

@ApiTags('Customers')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
@Controller('customers')
export class CustomersController {
  constructor(private readonly service: CustomersService) {}

  @Post()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('customers.create')
  @ApiOperation({ summary: 'Create a new customers' })
  @ApiCreatedResponse({ description: 'Customers created successfully' })
  @HttpCode(HttpStatus.CREATED)
  async create(@Body(ValidationPipe) dto: CreateCustomersDto) {
    const result = await this.service.create(dto);
    return { status: 'success', message: 'Customers created successfully', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR)
  @Permissions('customers.view')
  @ApiOperation({ summary: 'List customerss' })
  @ApiOkResponse({ description: 'Paginated list of customerss' })
  async list(@Query(ValidationPipe) query: any) {
    const result = await this.service.findAll(query);
    return { status: 'success', message: 'Customerss retrieved successfully', data: result, meta: { timestamp: new Date().toISOString(), pagination: { page: result.page, limit: result.limit, totalItems: result.total, totalPages: result.totalPages } } };
  }

  @Get('stats')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR)
  @Permissions('customers.view')
  @ApiOperation({ summary: 'Customers statistics' })
  @ApiOkResponse({ description: 'Customers stats' })
  async stats() {
    const result = await this.service.stats();
    return { status: 'success', message: 'Customers stats retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR)
  @Permissions('customers.view')
  @ApiOperation({ summary: 'Get customers by id' })
  @ApiOkResponse({ description: 'Customers found' })
  @ApiNotFoundResponse({ description: 'Customers not found' })
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    const result = await this.service.findOne(id);
    return { status: 'success', message: 'Customers retrieved successfully', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Put(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('customers.edit')
  @ApiOperation({ summary: 'Update customers' })
  @ApiOkResponse({ description: 'Customers updated successfully' })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: UpdateCustomersDto) {
    const result = await this.service.update(id, dto);
    return { status: 'success', message: 'Customers updated successfully', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Delete(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('customers.delete')
  @ApiOperation({ summary: 'Delete customers' })
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.service.remove(id);
    return { status: 'success', message: 'Customers deleted successfully', meta: { timestamp: new Date().toISOString() } };
  }
}
