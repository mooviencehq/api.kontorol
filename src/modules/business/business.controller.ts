import { ChangePlanDto } from './dto/plan.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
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
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiNotFoundResponse, ApiForbiddenResponse } from '@nestjs/swagger';
import { CommandBus } from '@nestjs/cqrs';
import { QueryBus } from '@nestjs/cqrs';
import { PermissionsGuard } from '../../core/permissions/permissions.guard';
import { Permissions, Roles } from '../../common/decorators/roles.decorator';
import { BusinessRole } from '../../core/roles/roles.enum';
import { CreateBusinessCommand } from './commands/create-business.command';
import { GetBusinessQuery } from './queries/get-business.query';
import { CreateBusinessResult } from './commands/create-business.command';
import { GetBusinessResult } from './queries/get-business.query';
import { UpdateBusinessDto } from './dto/create-business.dto';
import { BusinessService } from './business.service';
import { RequestIdInterceptor } from '../../common/interceptors/request-id.interceptor';
import { TransformInterceptor } from '../../common/guards/transform.interceptor';
import { ApiResponseDto } from '../../common/dto/api-response.dto';
import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { ValidationPipe } from '@nestjs/common';
import { CompleteBusinessOnboardingDto, CreateBusinessDto, InviteEmployeeDto, UpdateEmployeeDto } from './dto/create-business.dto';

/** Platform staff can act on any business; everyone else only on their own. */
function isPlatformStaff(user: any): boolean {
  return (user?.roles || []).some((role: string) => ['platform_admin', 'billing_admin', 'support_agent'].includes(role));
}
function assertOwnTenant(user: any, tenantId?: string) {
  if (isPlatformStaff(user)) return;
  if (!tenantId || tenantId !== user?.tenantId) throw new ForbiddenException('You can only access your own business');
}

@ApiTags('Business')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
@Controller('businesses')
export class BusinessController {
  constructor(
    private commandDispatcher: CommandBus,
    private queryDispatcher: QueryBus,
    private businessService: BusinessService,
  ) {}

  @Post()
  @Roles(BusinessRole.PLATFORM_ADMIN)
  @Permissions('tenant.manage')
  @ApiOperation({ summary: 'Create a new business tenant (platform admin only; owners sign up via /auth/register)' })
  @ApiCreatedResponse({ description: 'Business created successfully' })
  @HttpCode(HttpStatus.CREATED)
  async create(@Body(ValidationPipe) dto: CreateBusinessDto) {
    const command = new CreateBusinessCommand(
      dto.slug,
      dto.name,
      dto.legalName,
      dto.email,
      dto.phone,
      dto.logoUrl,
      dto.coverImageUrl,
      dto.plan as any,
      (dto.status as any) || 'Active',
      dto.ownerId,
      dto.branchCount || 0,
    );

    const result = await this.commandDispatcher.execute(command);

    return {
      status: 'success' as const,
      message: 'Business created successfully',
      data: result,
    };
  }

  @Get()
  @Roles(BusinessRole.PLATFORM_ADMIN)
  @Permissions('tenant.view')
  @ApiOperation({ summary: 'List all businesses (admin only)' })
  @ApiOkResponse({ description: 'List of businesses' })
  async list(@Query() query: { page?: number; limit?: number; status?: string }) {
    const businesses = await this.businessService.listAll();
    return {
      status: 'success' as const,
      message: 'Businesses retrieved',
      data: businesses,
      meta: {
        requestId: (query as any).requestId,
        timestamp: new Date().toISOString(),
      },
    };
  }

  @Get('plan')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.PLATFORM_ADMIN, BusinessRole.BILLING_ADMIN)
  @Permissions('tenant.subscription')
  @ApiOperation({ summary: 'Current plan, usage against its limits, and the plan catalogue' })
  @ApiOkResponse({ description: 'Plan overview' })
  async plan(@CurrentUser() user: any) {
    const data = await this.businessService.getPlanOverview(user.tenantId);
    return {
      status: 'success' as const,
      message: 'Plan retrieved',
      data,
      meta: { timestamp: new Date().toISOString() },
    };
  }

  @Get('me/onboarding')
  @Roles(BusinessRole.BUSINESS_OWNER)
  @Permissions('tenant.view')
  @ApiOperation({ summary: 'Get the current business onboarding profile' })
  async getOnboarding(@CurrentUser() user: any) {
    const data = await this.businessService.getOnboarding(user.tenantId);
    return { status: 'success' as const, message: 'Business onboarding retrieved', data };
  }

  @Put('me/onboarding')
  @Roles(BusinessRole.BUSINESS_OWNER)
  @Permissions('tenant.manage')
  @ApiOperation({ summary: 'Save the current business profile, branding, and primary outlet' })
  async completeOnboarding(
    @Body(ValidationPipe) dto: CompleteBusinessOnboardingDto,
    @CurrentUser() user: any,
  ) {
    const data = await this.businessService.completeOnboarding(user.tenantId, user.userId, dto);
    return { status: 'success' as const, message: 'Business setup saved', data };
  }

  @Get(':id')
  @Roles(BusinessRole.PLATFORM_ADMIN, BusinessRole.BUSINESS_OWNER)
  @Permissions('tenant.view', 'dashboard.view')
  @ApiOperation({ summary: 'Get business by ID' })
  @ApiOkResponse({ description: 'Business details' })
  @ApiNotFoundResponse({ description: 'Business not found' })
  async getById(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: any) {
    assertOwnTenant(user, id);
    const result = await this.queryDispatcher.execute(new GetBusinessQuery(id, undefined));
    return {
      status: 'success' as const,
      message: 'Business retrieved',
      data: result,
    };
  }

  @Get('slug/:slug')
  @Roles(BusinessRole.PLATFORM_ADMIN, BusinessRole.BUSINESS_OWNER)
  @Permissions('tenant.view', 'dashboard.view')
  @ApiOperation({ summary: 'Get business by slug' })
  @ApiOkResponse({ description: 'Business details' })
  @ApiNotFoundResponse({ description: 'Business not found' })
  async getBySlug(@Param('slug') slug: string, @CurrentUser() user: any) {
    const result = await this.queryDispatcher.execute(new GetBusinessQuery(undefined, slug));
    assertOwnTenant(user, (result as any)?.id ?? (result as any)?.business?.id);
    return {
      status: 'success' as const,
      message: 'Business retrieved',
      data: result,
    };
  }

  @Patch('plan')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.PLATFORM_ADMIN, BusinessRole.BILLING_ADMIN)
  @Permissions('tenant.subscription')
  @ApiOperation({ summary: 'Change the subscription plan for the current business' })
  @ApiOkResponse({ description: 'Plan changed' })
  async changePlan(@Body(ValidationPipe) dto: ChangePlanDto, @CurrentUser() user: any) {
    const data = await this.businessService.changePlan(user.tenantId, dto.plan, user);
    return {
      status: 'success' as const,
      message: data.requiresPayment
        ? `Complete payment to move to the ${dto.plan} plan`
        : `Your business is now on the ${dto.plan} plan`,
      data,
      meta: { timestamp: new Date().toISOString() },
    };
  }

  @Post('plan/verify')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.PLATFORM_ADMIN, BusinessRole.BILLING_ADMIN)
  @Permissions('tenant.subscription')
  @ApiOperation({ summary: 'Verify a plan checkout and apply the plan once paid' })
  @HttpCode(HttpStatus.OK)
  async verifyPlanPayment(@Body() body: { reference?: string }, @CurrentUser() user: any) {
    if (!body?.reference) throw new BadRequestException('Payment reference is required');
    const data = await this.businessService.confirmPlanPayment(body.reference, user.tenantId);
    return {
      status: 'success' as const,
      message: data.paymentStatus === 'paid' ? `Your business is now on the ${data.current.name} plan` : 'Payment not completed yet',
      data,
    };
  }

  @Patch(':id')
  @Roles(BusinessRole.PLATFORM_ADMIN, BusinessRole.BUSINESS_OWNER)
  @Permissions('tenant.manage')
  @ApiOperation({ summary: 'Update business' })
  @ApiOkResponse({ description: 'Business updated' })
  @ApiNotFoundResponse({ description: 'Business not found' })
  async update(@Param('id', ParseUUIDPipe) id: string, @Body(ValidationPipe) dto: UpdateBusinessDto, @CurrentUser() user: any) {
    assertOwnTenant(user, id);
    const updated = await this.businessService.updateSettings(id, dto, user.userId, isPlatformStaff(user));
    return {
      status: 'success' as const,
      message: 'Business updated successfully',
      data: updated,
    };
  }

  @Delete(':id')
  @Roles(BusinessRole.PLATFORM_ADMIN)
  @Permissions('tenant.manage')
  @ApiOperation({ summary: 'Suspend/delete business (admin only)' })
  @ApiOkResponse({ description: 'Business suspended' })
  @ApiNotFoundResponse({ description: 'Business not found' })
  @HttpCode(HttpStatus.OK)
  async archive(@Param('id', ParseUUIDPipe) id: string) {
    await this.businessService.setStatus(id, 'Suspended');
    return {
      status: 'success' as const,
      message: 'Business suspended successfully',
    };
  }
}
