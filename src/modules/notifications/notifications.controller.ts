import { BadRequestException, Body, Controller, Get, HttpCode, HttpStatus, Post, Query, UseFilters, UseInterceptors } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { BUSINESS_ROLES } from '../../core/roles/roles.enum';
import { RequestIdInterceptor } from '../../common/interceptors/request-id.interceptor';
import { TransformInterceptor } from '../../common/guards/transform.interceptor';
import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { NotificationsService } from './notifications.service';

@ApiTags('Notifications')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  private me(user: any) {
    if (!user?.tenantId) throw new BadRequestException('Notifications are available inside a business workspace');
    return { userId: user.userId, tenantId: user.tenantId };
  }

  @Get()
  @Roles(...BUSINESS_ROLES)
  @ApiOperation({ summary: 'My notifications (personal and business-wide)' })
  async list(@CurrentUser() user: any, @Query('page') page?: string, @Query('limit') limit?: string, @Query('unreadOnly') unreadOnly?: string) {
    const data = await this.service.listForUser(this.me(user), Math.max(1, Number(page) || 1), Math.min(100, Number(limit) || 20), unreadOnly === 'true');
    return { status: 'success', message: 'Notifications retrieved', data };
  }

  @Get('unread-count')
  @Roles(...BUSINESS_ROLES)
  async unread(@CurrentUser() user: any) {
    return { status: 'success', message: 'Unread count', data: { count: await this.service.unreadCount(this.me(user)) } };
  }

  @Post('read')
  @Roles(...BUSINESS_ROLES)
  @HttpCode(HttpStatus.OK)
  async read(@CurrentUser() user: any, @Body() body: { ids?: string[]; all?: boolean }) {
    if (body?.all) await this.service.markAllRead(this.me(user));
    else await this.service.markRead(this.me(user), Array.isArray(body?.ids) ? body.ids.slice(0, 200) : []);
    return { status: 'success', message: 'Notifications updated', data: { count: await this.service.unreadCount(this.me(user)) } };
  }
}
