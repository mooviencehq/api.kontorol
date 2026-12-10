import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtStrategy } from './strategies/jwt.strategy';
import { LocalStrategy } from './strategies/local.strategy';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { LocalAuthGuard } from './guards/local-auth.guard';
import { User, RefreshToken, VerificationCode } from './entities/user.entity';
import { Branch, Tenant } from '../tenant/entities/tenant.entity';
import { TokensService } from './tokens.service';
import { PermissionService } from '../core/permissions/permission.service';
import { EmailModule } from '../integrations/email/email.module';
import { PlatformAdminSeedService } from './auth.seed';
import { getAccessTokenExpiryOptions, getJwtSecret } from './jwt.config';
import { UserOutletAssignment } from '../modules/team/user-outlet-assignment.entity';
import { BusinessProfile } from '../modules/business/entities/business-profile.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([User, RefreshToken, VerificationCode, Tenant, Branch, UserOutletAssignment, BusinessProfile]),
    PassportModule,
    EmailModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: getJwtSecret(configService),
        signOptions: getAccessTokenExpiryOptions(configService),
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    PlatformAdminSeedService,
    JwtStrategy,
    LocalStrategy,
    JwtAuthGuard,
    LocalAuthGuard,
    TokensService,
    PermissionService,
  ],
  exports: [AuthService, JwtAuthGuard, LocalAuthGuard, TokensService, PermissionService],
})
export class AuthModule {}
