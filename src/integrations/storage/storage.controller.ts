import {
  Controller,
  Post,
  Delete,
  Body,
  Param,
  Get,
  UseInterceptors,
  UseFilters,
  HttpCode,
  HttpStatus,
  BadRequestException,
  ForbiddenException,
  UploadedFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiConsumes, ApiBody, ApiCreatedResponse } from '@nestjs/swagger';
import { StorageService } from './storage.service';
import { RequestIdInterceptor } from '../../common/interceptors/request-id.interceptor';
import { TransformInterceptor } from '../../common/guards/transform.interceptor';
import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { ValidationPipe } from '@nestjs/common';
import { Roles, Permissions } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { BusinessRole } from '../../core/roles/roles.enum';
import { Public } from '../../common/decorators/public.decorator';

interface AuthUser {
  userId: string;
  tenantId?: string;
  roles?: BusinessRole[];
}

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = /^image\/(png|jpe?g|webp|gif|svg\+xml)$/i;

const PLATFORM_ROLES: BusinessRole[] = [
  BusinessRole.PLATFORM_ADMIN,
  BusinessRole.SUPPORT_AGENT,
  BusinessRole.BILLING_ADMIN,
];

@Controller('storage')
@ApiTags('Storage')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
export class StorageController {
  constructor(private service: StorageService) {}

  @Post('upload')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.PLATFORM_ADMIN)
  @Permissions('tenant.branding')
  @ApiOperation({ summary: 'Upload a business image (logo, cover, product photo)' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    required: true,
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
        folder: { type: 'string', example: 'branding' },
      },
      required: ['file'],
    },
  })
  @ApiCreatedResponse({ description: 'File uploaded' })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES } }))
  @HttpCode(HttpStatus.CREATED)
  async upload(
    @UploadedFile() file: any,
    @Body('folder') folder: string,
    @CurrentUser() user: AuthUser,
  ) {
    if (!file || !file.buffer?.length) {
      throw new BadRequestException('A file is required (multipart field name: "file")');
    }
    if (!ALLOWED_IMAGE_TYPES.test(file.mimetype || '')) {
      throw new BadRequestException('Only PNG, JPEG, WEBP, GIF or SVG images can be uploaded');
    }

    const tenantSegment = user?.tenantId || 'platform';
    const safeFolder =
      String(folder || 'branding')
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 30) || 'branding';

    const dataUri = `data:${file.mimetype};base64,${file.buffer.toString('base64')}`;
    const result = await this.service.upload({
      file: dataUri,
      folder: `${safeFolder}/${tenantSegment}`,
    });

    return {
      status: 'success',
      message: 'File uploaded',
      data: result,
      meta: { timestamp: new Date().toISOString() },
    };
  }

  @Delete(':publicId')
  @Roles(BusinessRole.BUSINESS_OWNER, BusinessRole.BRANCH_MANAGER, BusinessRole.PLATFORM_ADMIN)
  @Permissions('tenant.branding')
  @ApiOperation({ summary: 'Delete an uploaded business image' })
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('publicId') publicId: string, @CurrentUser() user: AuthUser) {
    const isPlatform = (user?.roles || []).some((role) => PLATFORM_ROLES.includes(role));
    if (!isPlatform) {
      if (!user?.tenantId || !decodeURIComponent(publicId).includes(`/${user.tenantId}/`)) {
        throw new ForbiddenException('You can only delete files you uploaded for this business');
      }
    }
    await this.service.delete(publicId);
    return { status: 'success', message: 'File deleted', meta: { timestamp: new Date().toISOString() } };
  }

  @Get('provider')
  @ApiOperation({ summary: 'Get active storage provider' })
  async provider() {
    const provider = await this.service.getProviderName();
    return { status: 'success', message: 'Active storage provider', data: { provider }, meta: { timestamp: new Date().toISOString() } };
  }

  @Get('status')
  @Public()
  @HttpCode(HttpStatus.OK)
  async status() {
    const status = await this.service.getConfigurationStatus();
    return {
      status: 'success',
      message: 'Storage provider status retrieved',
      data: status,
      meta: { timestamp: new Date().toISOString() },
    };
  }
}
