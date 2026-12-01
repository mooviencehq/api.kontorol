import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Header,
} from '@nestjs/common';
import { ApiTags, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { AppService } from './app.service';
import { Public } from './common/decorators/public.decorator';

@ApiTags('Health')
@Public()
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'API root - information and links' })
  @ApiOkResponse({ description: 'API information' })
  getRoot() {
    return {
      name: 'Kontorol SaaS Backend',
      version: '1.0.0',
      description: 'Multi-Tenant Inventory, POS & Business Management Platform',
      endpoints: {
        health: '/api/v1/health',
        docs: '/api/docs',
        auth: '/api/v1/auth',
      },
      status: 'operational',
    };
  }

  @Get('health')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Health check endpoint' })
  @ApiOkResponse({ description: 'Service is healthy' })
  async health() {
    const health = await this.appService.healthCheck();

    if (health.status === 'healthy') {
      return {
        status: 'healthy',
        name: 'kontorol-api',
        timestamp: new Date().toISOString(),
        version: '1.0.0',
        uptime: process.uptime(),
        ...health.checks,
      };
    }

    return health;
  }

  @Get('health/live')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Kubernetes liveness probe' })
  live() {
    return { status: 'alive' };
  }

  @Get('health/ready')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Kubernetes readiness probe' })
  async ready() {
    const healthy = await this.appService.healthCheck();
    if (healthy.status === 'healthy') {
      return { status: 'ready' };
    }
    return { status: 'not_ready' };
  }
}
