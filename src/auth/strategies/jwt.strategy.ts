import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { JwtPayload } from '../interfaces/jwt-payload.interface';
import { TokensService } from '../tokens.service';


@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private configService: ConfigService,
    private tokensService: TokensService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_SECRET') || 'default-secret'
    });
  }

  async validate(payload: JwtPayload) {
    // Payload is validated by Passport-JWT (signature, expiry, issuer)
    // Here we can add additional checks: is user still active, not suspended, etc.
    const user = await this.tokensService.validateUser(payload.sub);

    if (!user) {
      throw new UnauthorizedException('User no longer exists or is suspended');
    }

    if (user.suspended) {
      throw new UnauthorizedException('Account suspended');
    }

    if (!user.emailVerified) {
      throw new UnauthorizedException('Email not verified');
    }

    return {
      userId: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      roles: user.roles,
      permissions: user.permissions,
      tenantId: user.tenantId,
      tenantSlug: user.tenant?.slug,
      businessName: user.tenant?.name,
      mfaEnabled: user.mfaEnabled,
    };
  }
}
