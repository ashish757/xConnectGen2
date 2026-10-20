import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  AllowPasswordChangeScope,
  AuthenticatedUser,
  clearRefreshCookie,
  CsrfGuard,
  CurrentUser,
  getRefreshCookieName,
  Public,
  RefreshCookieConfig,
  setRefreshCookie,
} from '@xconnect/common';
import { ErrorCode } from '@xconnect/contracts';
import { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';

function getAdminCookieConfig(): RefreshCookieConfig {
  const isProd = process.env.NODE_ENV === 'production';
  const sameSiteEnv = (process.env.COOKIE_SAMESITE || 'strict').toLowerCase();
  const sameSite: 'lax' | 'strict' | 'none' =
    sameSiteEnv === 'lax' ? 'lax' : sameSiteEnv === 'none' ? 'none' : 'strict';

  const secure =
    process.env.COOKIE_SECURE !== undefined
      ? process.env.COOKIE_SECURE === 'true'
      : isProd;

  const defaultLifetimeMs = 60 * 60 * 1000; // 1 hour default (admin sliding lifetime)
  const maxAgeMs = process.env.COOKIE_MAX_AGE_MS
    ? parseInt(process.env.COOKIE_MAX_AGE_MS, 10)
    : defaultLifetimeMs;

  return {
    cookieName:
      process.env.COOKIE_NAME ||
      process.env.REFRESH_COOKIE_NAME ||
      'xc_admin_refresh',
    sameSite,
    secure,
    path: '/auth',
    maxAgeMs,
  };
}

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Throttle({
    default: {
      limit: () =>
        process.env.THROTTLE_LOGIN_LIMIT
          ? parseInt(process.env.THROTTLE_LOGIN_LIMIT, 10)
          : 5,
      ttl: 60000,
    },
  })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const userAgent = req.headers['user-agent'];
    const result = await this.authService.login(
      dto.identifier,
      dto.password,
      userAgent,
    );

    const cookieConfig = getAdminCookieConfig();
    setRefreshCookie(res, result.refreshToken, cookieConfig);

    return {
      accessToken: result.accessToken,
      accessExpiresAt: result.accessExpiresAt,
      user: result.user,
    };
  }

  @Public()
  @UseGuards(CsrfGuard)
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const cookieConfig = getAdminCookieConfig();
    const cookieName = getRefreshCookieName(cookieConfig);
    const refreshToken = req.cookies?.[cookieName];

    if (!refreshToken || typeof refreshToken !== 'string') {
      throw new UnauthorizedException({
        code: ErrorCode.AUTHENTICATION_FAILED,
        message: 'Authentication failed',
      });
    }

    const userAgent = req.headers['user-agent'];
    const result = await this.authService.refresh(refreshToken, userAgent);

    setRefreshCookie(res, result.refreshToken, cookieConfig);

    return {
      accessToken: result.accessToken,
      accessExpiresAt: result.accessExpiresAt,
      user: result.user,
    };
  }

  @Public()
  @UseGuards(CsrfGuard)
  @Post('logout')
  async logout(@Req() req: Request, @Res() res: Response) {
    const cookieConfig = getAdminCookieConfig();
    const cookieName = getRefreshCookieName(cookieConfig);
    const refreshToken = req.cookies?.[cookieName];

    if (refreshToken && typeof refreshToken === 'string') {
      await this.authService.logout(refreshToken);
    }

    clearRefreshCookie(res, cookieConfig);
    return res.status(HttpStatus.NO_CONTENT).send();
  }

  @AllowPasswordChangeScope()
  @Post('change-password')
  async changePassword(
    @CurrentUser('userId') userId: string,
    @Body() dto: ChangePasswordDto,
    @Res() res: Response,
  ) {
    await this.authService.changePassword(
      userId,
      dto.currentPassword,
      dto.newPassword,
    );

    const cookieConfig = getAdminCookieConfig();
    clearRefreshCookie(res, cookieConfig);
    return res.status(HttpStatus.NO_CONTENT).send();
  }

  @Get('me')
  getMe(@CurrentUser() user: AuthenticatedUser) {
    return {
      userId: user.userId,
      role: user.role,
      scope: user.scope,
    };
  }
}
