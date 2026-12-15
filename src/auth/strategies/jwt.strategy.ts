import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { JwtPayload } from '../interfaces/jwt-payload.interface';
import { TokensService } from '../tokens.service';
import { getJwtSecret } from '../jwt.config';
import { PermissionService } from '../../core/permissions/permission.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private configService: ConfigService,
    private tokensService: TokensService,
    private permissionService: PermissionService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: getJwtSecret(configService),
    });
  }

  async validate(payload: JwtPayload) {
    // Payload is validated by Passport-JWT (signature, expiry).
    // Additional checks: the user still exists and is not suspended.
    const user = await this.tokensService.validateUser(payload.sub);

    if (!user) {
      throw new UnauthorizedException('User no longer exists');
    }

    if (user.suspended) {
      throw new UnauthorizedException('Account suspended');
    }

    if (!user.emailVerified) {
      throw new UnauthorizedException('Email not verified');
    }

    const tenantStatus = String(user.tenant?.status || '').toLowerCase();
    if (user.tenant && (tenantStatus === 'suspended' || user.tenant.active === false)) {
      throw new UnauthorizedException('This business has been suspended. Contact Kontorol support.');
    }

    return {
      userId: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      roles: user.roles,
      permissions: user.permissionOverrides ?? user.permissions ?? this.permissionService.getAllPermissionsForRoles(user.roles),
      tenantId: user.tenantId,
      branchId: user.branchId,
      outletIds: user.allowedBranchIds,
      outletRestricted: user.outletRestricted,
      tenantBranchIds: user.tenantBranchIds,
      primaryBranchId: (user as any).primaryBranchId || null,
      tenantSlug: user.tenant?.slug,
      businessName: user.tenant?.name,
      mfaEnabled: user.mfaEnabled,
      mustChangePassword: user.mustChangePassword,
    };
  }
}
