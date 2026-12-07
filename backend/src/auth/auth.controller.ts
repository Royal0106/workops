import { Body, Controller, Get, HttpCode, Post, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { minutes, Throttle } from '@nestjs/throttler';
import { CookieOptions, Response } from 'express';
import { durationToMs } from '../config/env.validation';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { AuthUser } from '../common/security/auth-user';
import { AUTH_COOKIE } from './auth.constants';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  private readonly cookieOptions: CookieOptions;

  constructor(
    private readonly auth: AuthService,
    config: ConfigService,
  ) {
    this.cookieOptions = {
      httpOnly: true, // not readable from JavaScript -> not stealable via XSS
      sameSite: 'strict', // not sent on cross-site requests -> CSRF protection
      // HTTPS-only in production. COOKIE_SECURE=false exists solely for running the production
      // image locally over plain http://localhost (docker compose --profile app).
      secure: config.get('COOKIE_SECURE') ? config.get('COOKIE_SECURE') === 'true' : config.get('NODE_ENV') === 'production',
      path: '/',
      maxAge: durationToMs(config.getOrThrow<string>('JWT_EXPIRES_IN')),
    };
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: minutes(1) } })
  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response) {
    const user = await this.auth.validateCredentials(dto.email, dto.password);
    res.cookie(AUTH_COOKIE, await this.auth.signToken(user), this.cookieOptions);
    return this.auth.profile(user);
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  logout(@Res({ passthrough: true }) res: Response): void {
    const { maxAge: _maxAge, ...clearOptions } = this.cookieOptions;
    res.clearCookie(AUTH_COOKIE, clearOptions);
  }

  @ApiCookieAuth(AUTH_COOKIE)
  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.auth.profile(user);
  }
}
