import {
  Controller,
  Get,
  Post,
  Body,
  Query,
  UseInterceptors,
  UseFilters,
  ValidationPipe,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions, Roles } from '../../common/decorators/roles.decorator';
import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { RequestIdInterceptor } from '../../common/interceptors/request-id.interceptor';
import { TransformInterceptor } from '../../common/guards/transform.interceptor';
import { BusinessRole } from '../../core/roles/roles.enum';
import { OfflinePosSyncDto } from './offline-pos.dto';
import { OfflinePosService } from './offline-pos.service';

interface OfflineUser {
  userId: string;
  tenantId?: string;
  branchId?: string;
}

@ApiTags('Offline point of sale')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
@Controller('offline-pos')
export class OfflinePosController {
  constructor(private readonly service: OfflinePosService) {}

  @Get('catalog')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER)
  // Cashiers ring up sales without `products.view`; the till still needs the
  // outlet catalogue to sell from.
  @Permissions('products.view', 'pos.sales')
  @ApiOperation({ summary: 'Get the authenticated outlet catalog for offline POS caching' })
  async catalog(
    @Query('branchId', ParseUUIDPipe) branchId: string,
    @CurrentUser() user: OfflineUser,
  ) {
    return {
      status: 'success',
      message: 'Offline POS catalog retrieved',
      data: await this.service.catalog(user.tenantId, branchId, user),
      meta: { timestamp: new Date().toISOString() },
    };
  }

  @Post('sync')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.CASHIER)
  @Permissions('pos.sales')
  @ApiOperation({ summary: 'Idempotently sync a locally queued cash sale' })
  async sync(
    @Body(ValidationPipe) dto: OfflinePosSyncDto,
    @CurrentUser() user: OfflineUser,
  ) {
    return {
      status: 'success',
      message: 'Offline sale synced',
      data: await this.service.sync(dto, user),
      meta: { timestamp: new Date().toISOString() },
    };
  }
}
