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
import { OrdersService } from './orders.service';
import { CreateOrdersDto, UpdateOrdersDto } from './orders.dto';

@ApiTags('Orders')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
@Controller('orders')
export class OrdersController {
  constructor(private readonly service: OrdersService) {}

  @Post()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('orders.create')
  @ApiOperation({ summary: 'Create a new orders' })
  @ApiCreatedResponse({ description: 'Orders created successfully' })
  @HttpCode(HttpStatus.CREATED)
  async create(@Body(ValidationPipe) dto: CreateOrdersDto) {
    const result = await this.service.create(dto);
    return { status: 'success', message: 'Orders created successfully', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get()
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR)
  @Permissions('orders.view')
  @ApiOperation({ summary: 'List orderss' })
  @ApiOkResponse({ description: 'Paginated list of orderss' })
  async list(@Query(ValidationPipe) query: any) {
    const result = await this.service.findAll(query);
    return { status: 'success', message: 'Orderss retrieved successfully', data: result, meta: { timestamp: new Date().toISOString(), pagination: { page: result.page, limit: result.limit, totalItems: result.total, totalPages: result.totalPages } } };
  }

  @Get('stats')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR)
  @Permissions('orders.view')
  @ApiOperation({ summary: 'Orders statistics' })
  @ApiOkResponse({ description: 'Orders stats' })
  async stats() {
    const result = await this.service.stats();
    return { status: 'success', message: 'Orders stats retrieved', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Get(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.AUDITOR)
  @Permissions('orders.view')
  @ApiOperation({ summary: 'Get orders by id' })
  @ApiOkResponse({ description: 'Orders found' })
  @ApiNotFoundResponse({ description: 'Orders not found' })
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    const result = await this.service.findOne(id);
    return { status: 'success', message: 'Orders retrieved successfully', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Put(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('orders.edit')
  @ApiOperation({ summary: 'Update orders' })
  @ApiOkResponse({ description: 'Orders updated successfully' })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: UpdateOrdersDto) {
    const result = await this.service.update(id, dto);
    return { status: 'success', message: 'Orders updated successfully', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Delete(':id')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER)
  @Permissions('orders.cancel')
  @ApiOperation({ summary: 'Delete orders' })
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.service.remove(id);
    return { status: 'success', message: 'Orders deleted successfully', meta: { timestamp: new Date().toISOString() } };
  }
}
