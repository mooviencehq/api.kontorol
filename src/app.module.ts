import { Module, OnModuleInit } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CqrsModule } from '@nestjs/cqrs';
import { APP_FILTER, APP_INTERCEPTOR, APP_GUARD } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { TenantModule } from './tenant/tenant.module';
import { BusinessModule } from './modules/business/business.module';
import { ProductModule } from './modules/product/product.module';
import { PosModule } from './modules/pos/pos.module';
import { OrdersModule } from './modules/orders/orders.module';
import { CustomersModule } from './modules/customers/customers.module';
import { SuppliersModule } from './modules/suppliers/suppliers.module';
import { PurchasesModule } from './modules/purchases/purchases.module';
import { FinanceModule } from './modules/finance/finance.module';
import { CashRegisterModule } from './modules/cash-register/cash-register.module';
import { OnlineStoreModule } from './modules/online-store/online-store.module';
import { MarketplaceModule } from './modules/marketplace/marketplace.module';
import { MissedSalesModule } from './modules/missed-sales/missed-sales.module';
import { ReportsModule } from './modules/reports/reports.module';
import { SettingsModule } from './modules/settings/settings.module';
import { TeamModule } from './modules/team/team.module';
import { PlatformAdminModule } from './modules/platform-admin/platform-admin.module';
import { PlatformConfigModule } from './modules/platform-config/platform-config.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { PaymentModule } from './integrations/payment/payment.module';
import { EmailModule } from './integrations/email/email.module';
import { StorageModule } from './integrations/storage/storage.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { RequestIdInterceptor } from './common/interceptors/request-id.interceptor';
import { TransformInterceptor } from './common/guards/transform.interceptor';
import { PermissionsGuard } from './core/permissions/permissions.guard';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { join } from 'path';
import { getAccessTokenExpiryOptions, getJwtSecret } from './auth/jwt.config';
import { CreateVerificationCodes1796195350338 } from './database/migrations/1796195350338-create-verification-codes';
import { AddSecurityFields1796195400000 } from './database/migrations/1796195400000-add-security-fields';
import { AddUserBranch1796195500000 } from './database/migrations/1796195500000-add-user-branch';

@Module({
  imports: [
    // Config
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),

    // TypeORM
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        type: 'postgres',
        host: configService.get('DB_HOST', 'localhost'),
        port: configService.get('DB_PORT', 5432),
        username: configService.get('DB_USER', 'kontorol'),
        password: configService.get('DB_PASSWORD', 'kontorol_dev_password'),
        database: configService.get('DB_NAME', 'kontorol'),
        autoLoadEntities: true,
        synchronize: configService.get('NODE_ENV') !== 'production',
        migrations: [CreateVerificationCodes1796195350338, AddSecurityFields1796195400000, AddUserBranch1796195500000],
        migrationsRun: configService.get('NODE_ENV') === 'production',
        logging: configService.get('NODE_ENV') === 'development',
        retryAttempts: 3,
        retryDelay: 1000,
        connectTimeoutMS: 5000,
      }),
    }),

    // JWT & Auth
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: getJwtSecret(configService),
        signOptions: getAccessTokenExpiryOptions(configService),
      }),
    }),

    PassportModule.register({ defaultStrategy: 'jwt' }),

    // CQRS
    CqrsModule,

    // Feature Modules
    AuthModule,
    TenantModule,
    BusinessModule,
    ProductModule,
    PosModule,
    OrdersModule,
    CustomersModule,
    SuppliersModule,
    PurchasesModule,
    FinanceModule,
    CashRegisterModule,
    OnlineStoreModule,
    MarketplaceModule,
    MissedSalesModule,
    ReportsModule,
    SettingsModule,
    TeamModule,
    PlatformAdminModule,
    PlatformConfigModule,
    DashboardModule,
    PaymentModule,
    EmailModule,
    StorageModule,
  ],

  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_FILTER,
      useClass: AllExceptionsFilter,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: RequestIdInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: TransformInterceptor,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: PermissionsGuard,
    },
  ],
})
export class AppModule implements OnModuleInit {
  constructor(private readonly appService: AppService) {}

  async onModuleInit() {
    // Warm up connections
    await this.appService.healthCheck();
  }
}
