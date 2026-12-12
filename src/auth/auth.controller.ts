import {
  Controller,
  Post,
  Get,
  Put,
  Delete,
  Body,
  Param,
  UseGuards,
  UseInterceptors,
  HttpCode,
  HttpStatus,
  Req,
  Res,
  UseFilters,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiOkResponse, ApiCreatedResponse, ApiBadRequestResponse, ApiUnauthorizedResponse, ApiForbiddenResponse, ApiBody } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { LocalAuthGuard } from './guards/local-auth.guard';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { AuthService, AuthIdentity } from './auth.service';
import { TokenPair } from './tokens.service';
import { RequestIdInterceptor } from '../common/interceptors/request-id.interceptor';
import { AllExceptionsFilter } from '../common/filters/all-exceptions.filter';
import { ValidationPipe } from '@nestjs/common';
import { Public } from '../common/decorators/public.decorator';
import { RateLimitGuard } from '../common/guards/rate-limit.guard';
import {
  RegisterDto,
  LoginDto,
  RefreshTokenDto,
  ForgotPasswordDto,
  ResetPasswordDto,
  ChangePasswordDto,
  EnableMfaDto,
  DisableMfaDto,
  VerifyEmailDto,
  VerifyLoginOtpDto,
  VerifyMfaDto,
  UpdateProfileDto,
} from './dto/auth.dto';

const REFRESH_COOKIE = 'refresh_token';
// Scoped to the auth surface (not the whole API) so logout, session listing and
// password changes can identify the current session — while business endpoints
// never receive the cookie.
const REFRESH_COOKIE_PATH = '/api/v1/auth';
// Older builds issued the refresh cookie at the site root. Browsers can keep
// both variants, so they are read/cleared explicitly too.
const LEGACY_REFRESH_COOKIE_PATH = '/';
const REFRESH_COOKIE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

function refreshCookieSameSite(): 'lax' | 'strict' | 'none' {
  const configured = (process.env.COOKIE_SAME_SITE || '').toLowerCase();
  if (configured === 'strict' || configured === 'none') return configured;
  return 'lax';
}

@ApiTags('Auth')
@UseInterceptors(RequestIdInterceptor)
@UseFilters(AllExceptionsFilter)
@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  // ─── Register ─────────────────────────────────────────────────────────

  @Post('register')
  @Public()
  @UseGuards(RateLimitGuard)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Register a new user' })
  @ApiCreatedResponse({ description: 'Registration successful, email verification required' })
  @ApiBadRequestResponse({ description: 'Validation error or email already exists' })
  async register(@Body(ValidationPipe) dto: RegisterDto) {
    const result = await this.authService.register(dto);

    return {
      status: 'success' as const,
      message: result.emailSent
        ? 'Registration successful. Please check your email to verify your account.'
        : 'Registration successful, but the verification email could not be sent. Use Resend verification code.',
      data: {
        userId: result.userId,
        email: result.email,
        requiresEmailVerification: true,
        emailSent: result.emailSent,
        emailDeliveryError: result.emailDeliveryError,
      },
    };
  }

  // ─── Current user ─────────────────────────────────────────────────────

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get current authenticated user' })
  async me(@Req() req: Request) {
    // Re-read the identity so computed fields (business profile completeness,
    // onboarding state) are always fresh after a reload or silent refresh.
    const identity = await this.authService.getIdentityById((req.user as any).userId);
    if (!identity) throw new UnauthorizedException('User no longer exists');
    return {
      status: 'success' as const,
      message: 'Current user retrieved',
      data: { user: this.toUserPayload(identity) },
      meta: { requestId: (req as any).requestId, timestamp: new Date().toISOString() },
    };
  }

  @Put('profile')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update current user profile' })
  async updateProfile(@Req() req: Request, @Body(ValidationPipe) dto: UpdateProfileDto) {
    const identity = req.user as unknown as AuthIdentity;
    const result = await this.authService.updateProfile(identity.userId, dto);
    return {
      status: 'success' as const,
      message: 'Profile updated',
      data: { user: this.toUserPayload(result) },
      meta: { requestId: (req as any).requestId, timestamp: new Date().toISOString() },
    };
  }

  // ─── Login ────────────────────────────────────────────────────────────

  @Post('login')
  @Public()
  @UseGuards(RateLimitGuard, LocalAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Login with email and password' })
  @ApiBody({ type: LoginDto })
  @ApiOkResponse({ description: 'Login successful, returns access token; MFA may be required' })
  @ApiUnauthorizedResponse({ description: 'Invalid credentials' })
  async login(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const identity = req.user as unknown as AuthIdentity;

    // Sign-in is password-only. Email OTPs are reserved for registration
    // (proving ownership of the mailbox) and password resets; asking for one on
    // every login doubled the friction without adding a second factor.
    if (!identity.emailVerified) {
      throw new UnauthorizedException(
        'Please verify your email address before signing in. Check your inbox for the verification code.',
      );
    }

    if (identity.mfaEnabled) {
      return this.mfaChallengeResponse(identity, 'Enter your authenticator code to continue', req);
    }

    return this.completeLogin(identity, req, res, 'Login successful');
  }

  // ─── Verify Login OTP ─────────────────────────────────────────────────

  @Post('verify-login-otp')
  @Public()
  @UseGuards(RateLimitGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify login OTP and issue tokens (or an MFA challenge)' })
  @ApiBody({ type: VerifyLoginOtpDto })
  async verifyLoginOtp(
    @Body(ValidationPipe) body: VerifyLoginOtpDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const email = body.email?.toLowerCase?.().trim();
    const identity = await this.authService.verifyLoginOtp(email, body.otp);
    if (!identity) {
      return {
        status: 'error' as const,
        message: 'Invalid or expired OTP',
        errors: { otp: ['Invalid or expired OTP code'] },
      };
    }

    if (identity.mfaEnabled) {
      return this.mfaChallengeResponse(identity, 'Enter your authenticator code to continue', req);
    }

    return this.completeLogin(identity, req, res, 'Login successful');
  }

  // ─── Verify MFA ───────────────────────────────────────────────────────

  @Post('verify-mfa')
  @Public()
  @UseGuards(RateLimitGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Complete login with a TOTP or recovery code' })
  @ApiBody({ type: VerifyMfaDto })
  @ApiOkResponse({ description: 'MFA verified, access token issued' })
  @ApiUnauthorizedResponse({ description: 'Invalid or expired MFA challenge or code' })
  async verifyMfa(
    @Body(ValidationPipe) body: VerifyMfaDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const identity = await this.authService.verifyMfaChallenge(body.mfaToken, body.code);
    if (!identity) {
      return {
        status: 'error' as const,
        message: 'Invalid or expired verification code',
        errors: { code: ['Invalid or expired verification code'] },
      };
    }

    return this.completeLogin(identity, req, res, 'Login successful');
  }

  // ─── Refresh Token ────────────────────────────────────────────────────

  @Post('refresh')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Refresh access token using refresh token cookie' })
  @ApiBody({ type: RefreshTokenDto, required: false })
  @ApiOkResponse({ description: 'New access token issued' })
  @ApiUnauthorizedResponse({ description: 'Invalid or expired refresh token' })
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    // A browser may hold more than one cookie with this name (e.g. a legacy
    // root-path cookie from an older build). Try each value so whichever one
    // belongs to a live session wins, instead of trusting a single stale value.
    const candidates = this.refreshTokenCandidates(req);

    if (candidates.length === 0) {
      this.clearRefreshCookies(res);
      throw new UnauthorizedException('No active session');
    }

    let result: TokenPair | null = null;
    for (const token of candidates) {
      result = await this.authService.refreshTokens(token);
      if (result) break;
    }

    if (!result) {
      this.clearRefreshCookies(res);
      throw new UnauthorizedException('Invalid or expired session');
    }

    this.setRefreshCookie(res, result.refreshToken);

    return {
      status: 'success' as const,
      message: 'Token refreshed',
      data: {
        accessToken: result.accessToken,
        expiresIn: result.expiresIn,
      },
      meta: { requestId: (req as any).requestId, timestamp: new Date().toISOString() },
    };
  }

  // ─── Logout ───────────────────────────────────────────────────────────

  @Post('logout')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Logout and invalidate refresh token' })
  @ApiBody({ type: RefreshTokenDto, required: false })
  @ApiOkResponse({ description: 'Logged out successfully' })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    for (const refreshToken of this.refreshTokenCandidates(req)) {
      await this.authService.revokeRefreshToken(refreshToken);
    }

    this.clearRefreshCookies(res);

    return {
      status: 'success' as const,
      message: 'Logged out successfully',
      meta: { requestId: (req as any).requestId, timestamp: new Date().toISOString() },
    };
  }

  // ─── Sessions & devices ───────────────────────────────────────────────

  @Get('sessions')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'List active sessions and devices for the current user' })
  async sessions(@Req() req: Request) {
    const identity = req.user as unknown as AuthIdentity;
    const current = req.cookies?.[REFRESH_COOKIE];
    const items = await this.authService.getSessions(identity.userId, current);

    return {
      status: 'success' as const,
      message: 'Active sessions retrieved',
      data: { items },
      meta: { requestId: (req as any).requestId, timestamp: new Date().toISOString() },
    };
  }

  @Delete('sessions/:id')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke a single session (sign a device out)' })
  async revokeSession(@Param('id') id: string, @Req() req: Request) {
    const identity = req.user as unknown as AuthIdentity;
    const revoked = await this.authService.revokeSession(identity.userId, id);
    if (!revoked) throw new NotFoundException('Session not found');

    return {
      status: 'success' as const,
      message: 'Session revoked',
      meta: { requestId: (req as any).requestId, timestamp: new Date().toISOString() },
    };
  }

  @Post('sessions/revoke-all')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign out every other device, keeping the current session' })
  async revokeAllSessions(@Req() req: Request) {
    const identity = req.user as unknown as AuthIdentity;
    const current = req.cookies?.[REFRESH_COOKIE];
    const revoked = await this.authService.revokeAllSessions(identity.userId, current);

    return {
      status: 'success' as const,
      message: 'Other sessions revoked',
      data: { revoked },
      meta: { requestId: (req as any).requestId, timestamp: new Date().toISOString() },
    };
  }

  // ─── Forgot Password ──────────────────────────────────────────────────

  @Post('forgot-password')
  @Public()
  @UseGuards(RateLimitGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request password reset OTP' })
  @ApiOkResponse({ description: 'If the account exists, a reset code is sent' })
  async forgotPassword(@Body(ValidationPipe) dto: ForgotPasswordDto) {
    const result = await this.authService.requestPasswordReset(dto.email);

    return {
      status: 'success' as const,
      message: result.message,
      data: { requiresAction: true },
    };
  }

  // ─── Reset Password ──────────────────────────────────────────────────

  @Post('reset-password')
  @Public()
  @UseGuards(RateLimitGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reset password using OTP' })
  @ApiOkResponse({ description: 'Password reset successfully' })
  @ApiBadRequestResponse({ description: 'Invalid OTP or validation error' })
  async resetPassword(@Body(ValidationPipe) dto: ResetPasswordDto) {
    const result = await this.authService.resetPassword(dto.otp, dto.newPassword);

    if (!result) {
      return {
        status: 'error' as const,
        message: 'Invalid or expired OTP',
        errors: { otp: ['Invalid or expired OTP code'] },
      };
    }

    return {
      status: 'success' as const,
      message: 'Password reset successfully. You can now login with your new password.',
    };
  }

  // ─── Change Password (Authenticated) ────────────────────────────────

  @Post('change-password')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Change password for authenticated user' })
  @ApiOkResponse({ description: 'Password changed successfully' })
  @ApiBadRequestResponse({ description: 'Current password incorrect' })
  async changePassword(@Body(ValidationPipe) dto: ChangePasswordDto, @Req() req: Request) {
    const identity = req.user as unknown as AuthIdentity;
    const current = req.cookies?.[REFRESH_COOKIE];

    const result = await this.authService.changePassword(
      identity.userId,
      dto.currentPassword,
      dto.newPassword,
      current,
    );

    if (!result) {
      return {
        status: 'error' as const,
        message: 'Current password is incorrect',
        errors: { currentPassword: ['Current password is incorrect'] },
      };
    }

    return {
      status: 'success' as const,
      message: 'Password changed successfully',
    };
  }

  // ─── Enable MFA ──────────────────────────────────────────────────────

  @Post('mfa/enable')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Enable multi-factor authentication' })
  @ApiOkResponse({ description: 'MFA enrollment secret (first call) or enabled state (code confirmed)' })
  @ApiForbiddenResponse({ description: 'MFA already enabled' })
  async enableMfa(@Body(ValidationPipe) dto: EnableMfaDto, @Req() req: Request) {
    const identity = req.user as unknown as AuthIdentity;
    const result = await this.authService.enableMfa(identity.userId, dto.code);

    if (!result) {
      return {
        status: 'error' as const,
        message: 'Invalid MFA code',
        errors: { code: ['Invalid verification code'] },
      };
    }

    return {
      status: 'success' as const,
      message: result.enabled ? 'MFA enabled successfully' : 'Scan the QR code to continue',
      data: result,
    };
  }

  @Post('mfa/disable')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Disable multi-factor authentication' })
  @ApiOkResponse({ description: 'MFA disabled' })
  @ApiBadRequestResponse({ description: 'Current password required' })
  async disableMfa(@Body(ValidationPipe) dto: DisableMfaDto, @Req() req: Request) {
    const identity = req.user as unknown as AuthIdentity;
    const result = await this.authService.disableMfa(identity.userId, dto.password);

    if (!result) {
      return {
        status: 'error' as const,
        message: 'Current password is incorrect',
        errors: { password: ['Current password is incorrect'] },
      };
    }

    return {
      status: 'success' as const,
      message: 'MFA disabled successfully',
    };
  }

  // ─── Verify Email ────────────────────────────────────────────────────

  @Post('verify-email')
  @Public()
  @UseGuards(RateLimitGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify email address using OTP' })
  @ApiOkResponse({ description: 'Email verified' })
  @ApiBadRequestResponse({ description: 'Invalid OTP' })
  async verifyEmail(@Body(ValidationPipe) dto: VerifyEmailDto) {
    const result = await this.authService.verifyEmail(dto.otp);

    if (!result) {
      return {
        status: 'error' as const,
        message: 'Invalid or expired OTP',
        errors: { otp: ['Invalid or expired OTP code'] },
      };
    }

    return {
      status: 'success' as const,
      message: 'Email verified successfully',
      data: { email: typeof result === 'string' ? result : '' },
    };
  }

  // ─── Resend Verification ─────────────────────────────────────────────

  @Post('resend-verification')
  @Public()
  @UseGuards(RateLimitGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Resend email verification OTP' })
  @ApiOkResponse({ description: 'Verification email resent' })
  @ApiBadRequestResponse({ description: 'Email not found or already verified' })
  async resendVerification(@Body(ValidationPipe) dto: ForgotPasswordDto) {
    const result = await this.authService.resendVerification(dto.email);

    if (!result) {
      return {
        status: 'error' as const,
        message: 'Email not found or already verified',
      };
    }

    return {
      status: 'success' as const,
      message: result.sent ? 'Verification email sent' : 'Verification code created but email delivery failed',
      data: {
        requiresAction: true,
        emailSent: result.sent,
        emailDeliveryError: result.error,
      },
    };
  }

  // ─── Internal helpers ─────────────────────────────────────────────────

  private toUserPayload(identity: AuthIdentity) {
    return {
      id: identity.userId,
      email: identity.email,
      firstName: identity.firstName,
      lastName: identity.lastName,
      roles: identity.roles,
      permissions: identity.permissions,
      tenantId: identity.tenantId,
      tenantSlug: identity.tenantSlug,
      businessName: identity.businessName,
      onboardingCompleted: identity.onboardingCompleted,
      businessProfileComplete: identity.businessProfileComplete,
      branchId: (identity as any).branchId,
      mfaEnabled: identity.mfaEnabled,
      mustChangePassword: identity.mustChangePassword,
    };
  }

  private mfaChallengeResponse(identity: AuthIdentity, message: string, req: Request) {
    const challenge = this.authService.createMfaChallenge(identity.userId);
    return {
      status: 'success' as const,
      message,
      data: {
        requiresMfa: true,
        email: identity.email,
        ...challenge,
      },
      meta: { requestId: (req as any).requestId, timestamp: new Date().toISOString() },
    };
  }

  private async completeLogin(
    identity: AuthIdentity,
    req: Request,
    res: Response,
    message: string,
  ) {
    const tokens = await this.authService.generateTokens(
      { userId: identity.userId },
      { ipAddress: req.ip, userAgent: req.get('User-Agent') },
    );

    this.setRefreshCookie(res, tokens.refreshToken);

    return {
      status: 'success' as const,
      message,
      data: {
        accessToken: tokens.accessToken,
        expiresIn: tokens.expiresIn,
        user: this.toUserPayload(identity),
      },
      meta: { requestId: (req as any).requestId, timestamp: new Date().toISOString() },
    };
  }

  private setRefreshCookie(res: Response, refreshToken: string) {
    const sameSite = refreshCookieSameSite();
    res.cookie(REFRESH_COOKIE, refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production' || sameSite === 'none',
      sameSite,
      maxAge: REFRESH_COOKIE_MAX_AGE,
      path: REFRESH_COOKIE_PATH,
    });
    // Drop any legacy root-path variant so it cannot shadow this session.
    res.clearCookie(REFRESH_COOKIE, { path: LEGACY_REFRESH_COOKIE_PATH });
  }

  /** Every refresh token presented with this request, most specific first. */
  private refreshTokenCandidates(req: Request): string[] {
    const values: string[] = [];
    const header = req.headers?.cookie || '';
    const prefix = `${REFRESH_COOKIE}=`;

    for (const part of header.split(';')) {
      const trimmed = part.trim();
      if (!trimmed.startsWith(prefix)) continue;
      const raw = trimmed.slice(prefix.length);
      try {
        values.push(decodeURIComponent(raw));
      } catch {
        values.push(raw);
      }
    }

    const bodyToken = (req.body as any)?.refreshToken;
    if (typeof bodyToken === 'string' && bodyToken) values.push(bodyToken);

    const parsed = req.cookies?.[REFRESH_COOKIE];
    if (typeof parsed === 'string' && parsed) values.push(parsed);

    return Array.from(new Set(values.filter(Boolean)));
  }

  /** Expire every path the refresh cookie may have been issued on. */
  private clearRefreshCookies(res: Response) {
    res.clearCookie(REFRESH_COOKIE, { path: REFRESH_COOKIE_PATH });
    res.clearCookie(REFRESH_COOKIE, { path: LEGACY_REFRESH_COOKIE_PATH });
  }
}
