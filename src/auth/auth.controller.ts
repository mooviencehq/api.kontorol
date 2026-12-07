import {
  Controller,
  Post,
  Get,
  Put,
  Body,
  UseGuards,
  UseInterceptors,
  HttpCode,
  HttpStatus,
  Req,
  Res,
  UseFilters,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiOkResponse, ApiCreatedResponse, ApiBadRequestResponse, ApiUnauthorizedResponse, ApiForbiddenResponse, ApiBody } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { LocalAuthGuard } from './guards/local-auth.guard';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { AuthService } from './auth.service';
import { RequestIdInterceptor } from '../common/interceptors/request-id.interceptor';
import { AllExceptionsFilter } from '../common/filters/all-exceptions.filter';
import { ValidationPipe } from '@nestjs/common';
import { Public } from '../common/decorators/public.decorator';
import { RegisterDto, LoginDto, RefreshTokenDto, ForgotPasswordDto, ResetPasswordDto, ChangePasswordDto, EnableMfaDto, VerifyEmailDto, UpdateProfileDto } from './dto/auth.dto';
import { ApiResponseDto } from '../common/dto/api-response.dto';

@ApiTags('Auth')
@UseInterceptors(RequestIdInterceptor)
@UseFilters(AllExceptionsFilter)
@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  // ─── Register ─────────────────────────────────────────────────────────

  @Post('register')
  @Public()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Register a new user' })
  @ApiCreatedResponse({ description: 'Registration successful, email verification required' })
  @ApiBadRequestResponse({ description: 'Validation error or email already exists' })
  async register(@Body(ValidationPipe) dto: RegisterDto) {
    const result = await this.authService.register(dto);

    return {
      status: 'success' as const,
      message: 'Registration successful. Please check your email to verify your account.',
      data: {
        userId: result.userId,
        email: result.email,
        requiresEmailVerification: true,
      },
    };
  }

  // ─── Current user ─────────────────────────────────────────────────────

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get current authenticated user' })
  async me(@Req() req: Request) {
    const u = req.user as any
    return {
      status: 'success' as const,
      message: 'Current user retrieved',
      data: {
        user: {
          id: u.userId,
          email: u.email,
          firstName: u.firstName,
          lastName: u.lastName,
          roles: u.roles,
          permissions: u.permissions,
          tenantId: u.tenantId,
          tenantSlug: u.tenantSlug,
          businessName: u.businessName,
          mfaEnabled: u.mfaEnabled,
        },
      },
      meta: { requestId: (req as any).requestId, timestamp: new Date().toISOString() },
    }
  }

  @Put('profile')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update current user profile' })
  async updateProfile(@Req() req: Request, @Body(ValidationPipe) dto: UpdateProfileDto) {
    const user = req.user as any
    const result = await this.authService.updateProfile(user.userId, dto)
    return {
      status: 'success' as const,
      message: 'Profile updated',
      data: {
        user: {
          id: result.userId,
          email: result.email,
          firstName: result.firstName,
          lastName: result.lastName,
          roles: result.roles,
          permissions: result.permissions,
          tenantId: result.tenantId,
          tenantSlug: result.tenantSlug,
          businessName: result.businessName,
          mfaEnabled: result.mfaEnabled,
        },
      },
      meta: { requestId: (req as any).requestId, timestamp: new Date().toISOString() },
    }
  }

  // ─── Login ────────────────────────────────────────────────────────────

  @Post('login')
  @Public()
  @UseGuards(LocalAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Login with email and password' })
  @ApiBody({ type: LoginDto })
  @ApiOkResponse({ description: 'Login successful, returns access and refresh tokens' })
  @ApiUnauthorizedResponse({ description: 'Invalid credentials' })
  async login(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const user = req.user as any;

    // Issue an email OTP for this login attempt.
    await this.authService.issueLoginOtp(user.email);

    return {
      status: 'success' as const,
      message: 'Verification code sent to your email',
      data: {
        requiresOtp: true,
        email: user.email,
      },
      meta: { requestId: (req as any).requestId, timestamp: new Date().toISOString() },
    };
  }

  // ─── Verify Login OTP ─────────────────────────────────────────────────

  @Post('verify-login-otp')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify login OTP and issue tokens' })
  @ApiBody({ schema: { type: 'object', properties: { email: { type: 'string' }, otp: { type: 'string' } }, required: ['email', 'otp'] } })
  async verifyLoginOtp(@Body(ValidationPipe) body: any, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const email = (body?.email as string)?.toLowerCase?.().trim();
    const otp = body?.otp as string;
    const identity = await this.authService.verifyLoginOtp(email, otp);
    if (!identity) {
      return {
        status: 'error' as const,
        message: 'Invalid or expired OTP',
        errors: { otp: ['Invalid or expired OTP code'] },
      };
    }

    const tokens = await this.authService.generateTokens(identity, {
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
    });

    res.cookie('refresh_token', tokens.refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/api/v1/auth/refresh',
    });

    return {
      status: 'success' as const,
      message: 'Login successful',
      data: {
        accessToken: tokens.accessToken,
        expiresIn: tokens.expiresIn,
        user: {
          id: identity.userId,
          email: identity.email,
          firstName: identity.firstName,
          lastName: identity.lastName,
          roles: identity.roles,
          permissions: identity.permissions,
          tenantId: identity.tenantId,
          tenantSlug: identity.tenantSlug,
          businessName: identity.businessName,
          mfaEnabled: identity.mfaEnabled,
        },
      },
      meta: { requestId: (req as any).requestId, timestamp: new Date().toISOString() },
    };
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
    const refreshToken = req.cookies?.refresh_token || (req.body as any)?.refreshToken;

    if (!refreshToken) {
      return {
        status: 'error' as const,
        message: 'Refresh token required',
        meta: { requestId: (req as any).requestId, timestamp: new Date().toISOString() },
      };
    }

    const result = await this.authService.refreshTokens(refreshToken);

    if (!result) {
      res.clearCookie('refresh_token', { path: '/api/v1/auth/refresh' });
      return {
        status: 'error' as const,
        message: 'Invalid or expired refresh token',
        meta: { requestId: (req as any).requestId, timestamp: new Date().toISOString() },
      };
    }

    // Set new refresh token cookie
    res.cookie('refresh_token', result.refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/api/v1/auth/refresh',
    });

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
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Logout and invalidate refresh token' })
  @ApiBody({ type: RefreshTokenDto, required: false })
  @ApiOkResponse({ description: 'Logged out successfully' })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const refreshToken = req.cookies?.refresh_token || (req.body as any)?.refreshToken;

    if (refreshToken) {
      await this.authService.revokeRefreshToken(refreshToken);
    }

    res.clearCookie('refresh_token', { path: '/api/v1/auth/refresh' });

    return {
      status: 'success' as const,
      message: 'Logged out successfully',
      meta: { requestId: (req as any).requestId, timestamp: new Date().toISOString() },
    };
  }

  // ─── Forgot Password ──────────────────────────────────────────────────

  @Post('forgot-password')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request password reset OTP' })
  @ApiOkResponse({ description: 'OTP sent to email' })
  @ApiBadRequestResponse({ description: 'Email not found' })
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
    const user = (req as any).user;

    const result = await this.authService.changePassword(user.userId, dto.currentPassword, dto.newPassword);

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
  @ApiOkResponse({ description: 'MFA enabled, returns secret and QR code URI' })
  @ApiForbiddenResponse({ description: 'MFA already enabled' })
  async enableMfa(@Body(ValidationPipe) dto: EnableMfaDto, @Req() req: Request) {
    const user = (req as any).user;

    const result = await this.authService.enableMfa(user.userId, dto.code);

    if (!result) {
      return {
        status: 'error' as const,
        message: 'Invalid MFA code',
        errors: { code: ['Invalid verification code'] },
      };
    }

    return {
      status: 'success' as const,
      message: 'MFA enabled successfully',
      data: result,
    };
  }

  @Post('mfa/disable')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Disable multi-factor authentication' })
  @ApiOkResponse({ description: 'MFA disabled' })
  @ApiBadRequestResponse({ description: 'Current password required' })
  async disableMfa(@Body(ValidationPipe) dto: ChangePasswordDto, @Req() req: Request) {
    const user = (req as any).user;

    const result = await this.authService.disableMfa(user.userId, dto.currentPassword);

    if (!result) {
      return {
        status: 'error' as const,
        message: 'Current password is incorrect',
        errors: { currentPassword: ['Current password is incorrect'] },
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
      data: { email: typeof result === "string" ? result : "" },
    };
  }

  // ─── Resend Verification ─────────────────────────────────────────────

  @Post('resend-verification')
  @Public()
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
      message: 'Verification email sent',
      data: { requiresAction: true },
    };
  }
}
