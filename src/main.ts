import { NestExpressApplication } from '@nestjs/platform-express';
import { NestFactory, Reflector } from '@nestjs/core';
import { ValidationPipe, ClassSerializerInterceptor } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { RequestIdInterceptor } from './common/interceptors/request-id.interceptor';
import { TenantContextInterceptor } from './common/interceptors/tenant-context.interceptor';
import { AuditInterceptor } from './common/interceptors/audit.interceptor';
import { DataSource } from 'typeorm';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['error', 'warn', 'log', 'debug'],
    rawBody: true,
  });

  // Product CSV imports and image data can exceed the 100kb default.
  app.useBodyParser('json', { limit: '6mb' });
  app.useBodyParser('urlencoded', { limit: '6mb', extended: true });

  // Cookies carry the httpOnly refresh token, so they must be parsed.
  app.use(cookieParser());

  // Baseline security headers. CSP is disabled because Swagger UI loads
  // inline scripts and styles from the docs page.
  app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: false }));

  // Enable CORS. A wildcard origin is invalid with credentials, so reflect the
  // configured origins (or the request origin when none are configured).
  const configuredOrigins = (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.enableCors({
    origin: configuredOrigins.length > 0 ? configuredOrigins : true,
    credentials: true,
  });

  // Global prefix
  app.setGlobalPrefix('api/v1');

  // Global validation pipe
  app.useGlobalPipes(new ValidationPipe({
    whitelist: false,
    forbidNonWhitelisted: false,
    transform: true,
    transformOptions: {
      enableImplicitConversion: true,
    },
  }));

  // Global interceptors
  app.useGlobalInterceptors(new TenantContextInterceptor());
  app.useGlobalInterceptors(new RequestIdInterceptor());
  app.useGlobalInterceptors(new AuditInterceptor(app.get(DataSource)));
  app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector), {
    exposeUnsetFields: true,
  }));

  // Global exception filter
  app.useGlobalFilters(new AllExceptionsFilter());

  // ─── Swagger Documentation ──────────────────────────────────────────────
  const config = new DocumentBuilder()
    .setTitle('Kontorol SaaS API')
    .setDescription(
      `API documentation for the Kontorol Multi-Tenant Inventory, POS & Business Management Platform.

## Architecture

This API follows a **CQRS (Command Query Responsibility Segregation)** pattern:
- **Commands** (POST/PUT/DELETE) mutate state and emit events
- **Queries** (GET) read state with optional filters

## Authentication

All endpoints (except /auth/*) require a Bearer JWT token in the Authorization header.

## Multi-Tenancy

Business requests are scoped to the tenant in the authenticated JWT. Client-supplied tenant IDs in request bodies and query parameters are ignored.

## Unified Response Pattern

All API responses follow this structure:
\`\`\`json
{
  "status": "success",  // or "error"
  "message": "Operation completed",
  "data": { ... },       // Response payload
  "errors": { ... },     // Field-level errors (on validation failures)
  "meta": {
    "requestId": "uuid",
    "timestamp": "ISO-8601",
    "pagination": { ... }  // For paginated responses
  }
}
\`\`\`

## RBAC (Role-Based Access Control)

Roles and permissions are enforced via guards. Each endpoint declares required roles/permissions.

### Business Roles
- \`business_owner\` - Full business access
- \`branch_manager\` - Branch management
- \`cashier\` - POS operations
- \`inventory_officer\` - Inventory management
- \`accountant\` - Financial operations
- \`procurement_officer\` - Purchasing
- \`sales_representative\` - Sales
- \`auditor\` - Read-only access

### Platform Roles
- \`platform_admin\` - Platform-wide access
- \`support_agent\` - Support operations
- \`billing_admin\` - Billing operations`,
    )
    .setVersion('1.0.0')
    .setContact('Kontorol Support', 'https://kontorol.com', 'hello@kontorol.com')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Enter your JWT token',
      },
      'JWT-auth',
    )
    .addTag('Auth', 'Authentication endpoints')
    .addTag('Tenants', 'Multi-tenant management')
    .addTag('Business', 'Multi-tenant business management')
    .addTag('Products', 'Product catalog and inventory')
    .addTag('Point of sale', 'Point of sale operations')
    .addTag('Orders', 'Sales orders and POS')
    .addTag('Customers', 'Customer management')
    .addTag('Suppliers', 'Supplier management')
    .addTag('Purchasing', 'Purchase orders and receiving')
    .addTag('Finance', 'Financial management')
    .addTag('Cash register', 'Cash register management')
    .addTag('Online store', 'Online storefront')
    .addTag('Marketplace', 'Marketplace integrations')
    .addTag('Missed sales', 'Missed sales tracking')
    .addTag('Reports', 'Reporting and analytics')
    .addTag('Settings', 'Business settings')
    .addTag('Team & access', 'Team and access management')
    .addTag('Platform admin', 'Platform administration')
    .addTag('Dashboard', 'Dashboard and overview')
    .addTag('Payments', 'Payment processing')
    .addTag('Email', 'Email delivery')
    .addTag('Storage', 'File storage')
    .addTag('Health', 'Health checks')
    .addTag('Notifications', 'Notifications and alerts')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document, {
    swaggerOptions: {
      persistAuthorization: true,
      filter: true,
      displayRequestDuration: true,
    },
    customCss: `
      .swagger-ui .topbar { display: none; }
      .swagger-ui .info { max-width: 800px; margin: 0 auto; }
    `,
  });

  const port = process.env.PORT || 3000;

  await app.listen(port);

  console.log(`
╔══════════════════════════════════════════════════════════════╗
║           KONTOROL SAAS BACKEND - READY                        ║
╠══════════════════════════════════════════════════════════════╣
║  API Base URL:      http://localhost:${port}/api/v1                  ║
║  Swagger Docs:      http://localhost:${port}/api/docs                ║
║  Health Check:      http://localhost:${port}/api/v1/health           ║
╠══════════════════════════════════════════════════════════════╣
║  Environment:       ${process.env.NODE_ENV || 'development'}                        ║
║  Database:          ${process.env.DB_HOST || 'localhost'}:${process.env.DB_PORT || '5432'}                       ║
╚══════════════════════════════════════════════════════════════╝
  `);
}

bootstrap().catch((error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});
