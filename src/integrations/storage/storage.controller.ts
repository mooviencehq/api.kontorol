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
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiOkResponse, ApiCreatedResponse, ApiBody } from '@nestjs/swagger';
import { StorageService } from './storage.service';
import { RequestIdInterceptor } from '../../common/interceptors/request-id.interceptor';
import { TransformInterceptor } from '../../common/guards/transform.interceptor';
import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { ValidationPipe } from '@nestjs/common';

@Controller('storage')
@ApiTags('Storage')
@ApiBearerAuth()
@UseInterceptors(RequestIdInterceptor, TransformInterceptor)
@UseFilters(AllExceptionsFilter)
export class StorageController {
  constructor(private service: StorageService) {}

  @Post('upload')
  @ApiOperation({ summary: 'Upload a file' })
  @ApiBody({ required: true, schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' }, folder: { type: 'string' } }, required: ['file'], example: { folder: 'products' } } })
  @ApiCreatedResponse({ description: 'File uploaded' })
  @HttpCode(HttpStatus.CREATED)
  async upload(@Body(ValidationPipe) body: any) {
    const result = await this.service.upload(body);
    return { status: 'success', message: 'File uploaded', data: result, meta: { timestamp: new Date().toISOString() } };
  }

  @Delete(':publicId')
  @ApiOperation({ summary: 'Delete a file' })
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('publicId') publicId: string) {
    await this.service.delete(publicId);
    return { status: 'success', message: 'File deleted', meta: { timestamp: new Date().toISOString() } };
  }

  @Get('provider')
  @ApiOperation({ summary: 'Get active storage provider' })
  async provider() {
    return { status: 'success', message: 'Active storage provider', data: { provider: this.service.getProviderName() }, meta: { timestamp: new Date().toISOString() } };
  }
}