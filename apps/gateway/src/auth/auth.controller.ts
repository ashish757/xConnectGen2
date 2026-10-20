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
  CurrentUser,
  Public,
} from '@xconnect/common';
import { ErrorCode } from '@xconnect/contracts';
import { Request, Response } from 'express';
import {
  getClearCookieOptions,
  getRefreshCookieName,
  getRefreshCookieOptions,
} from '../common/cookie.util';
import { CsrfGuard } from '../common/guards/csrf.guard';
import { AuthService } from './auth.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { LoginDto } from './dto/login.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Throttle({
    default: {
      limit: () =>
        process.env.THROTTLE_FORGOT_LIMIT
          ? parseInt(process.env.THROTTLE_FORGOT_LIMIT, 10)
          : 5,
      ttl: 60000,
    },
  })
  @Post('forgot-password')
  @HttpCode(HttpStatus.ACCEPTED)
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    await this.authService.forgotPassword(dto.identifier);
    return {
      message:
        'If the account exists, a code has been sent to the registered email',
    };
  }

  @Public()
  @Throttle({
    default: {
      limit: () =>
        process.env.THROTTLE_RESET_LIMIT
          ? parseInt(process.env.THROTTLE_RESET_LIMIT, 10)
          : process.env.THROTTLE_FORGOT_LIMIT
            ? parseInt(process.env.THROTTLE_FORGOT_LIMIT, 10)
            : 5,
      ttl: 60000,
    },
  })
  @Post('reset-password')
  async resetPassword(
    @Body() dto: ResetPasswordDto,
    @Res() res: Response,
  ) {
    await this.authService.resetPassword(
      dto.identifier,
      dto.otp,
      dto.newPassword,
    );

    res.clearCookie(getRefreshCookieName(), getClearCookieOptions());
    return res.status(HttpStatus.NO_CONTENT).send();
  }

  @Public()
  @Throttle({
    default: {
      limit: () =>
        process.env.THROTTLE_LOGIN_LIMIT
          ? parseInt(process.env.THROTTLE_LOGIN_LIMIT, 10)
          : 10,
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

    res.cookie(
      getRefreshCookieName(),
      result.refreshToken,
      getRefreshCookieOptions(),
    );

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
    const cookieName = getRefreshCookieName();
    const refreshToken = req.cookies?.[cookieName];

    if (!refreshToken || typeof refreshToken !== 'string') {
      throw new UnauthorizedException({
        code: ErrorCode.AUTHENTICATION_FAILED,
        message: 'Authentication failed',
      });
    }

    const userAgent = req.headers['user-agent'];
    const result = await this.authService.refresh(refreshToken, userAgent);

    res.cookie(
      cookieName,
      result.refreshToken,
      getRefreshCookieOptions(),
    );

    return {
      accessToken: result.accessToken,
      accessExpiresAt: result.accessExpiresAt,
      user: result.user,
    };
  }

  @Public()
  @UseGuards(CsrfGuard)
  @Post('logout')
  async logout(
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const cookieName = getRefreshCookieName();
    const refreshToken = req.cookies?.[cookieName];

    if (refreshToken && typeof refreshToken === 'string') {
      await this.authService.logout(refreshToken);
    }

    res.clearCookie(cookieName, getClearCookieOptions());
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

    res.clearCookie(getRefreshCookieName(), getClearCookieOptions());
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
