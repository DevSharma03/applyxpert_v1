import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import { ApiCookieAuth, ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ENV, type Env } from '../../core/config/env.js';
import { REFRESH_COOKIE } from './auth.constants.js';
import { AuthService, type Session } from './auth.service.js';
import type { AuthUser } from './auth.types.js';
import { clearSessionCookies, readCookie, setSessionCookies } from './cookies.js';
import { AuthThrottle, CurrentUser, Public, SkipCsrf } from './decorators.js';
import { LoginDto, RegisterDto, SessionView, UserView } from './dto/auth.dto.js';

@ApiTags('auth')
@Controller()
export class AuthController {
  constructor(private readonly auth: AuthService, @Inject(ENV) private readonly env: Env) {}

  private readonly secure = () => this.env.NODE_ENV !== 'development';
  private send(res: Response, s: Session): SessionView {
    setSessionCookies(res, this.secure(), s);
    return { user: s.user };
  }

  @Public() @SkipCsrf() @AuthThrottle()
  @Post('auth/register')
  @ApiCreatedResponse({ type: SessionView })
  async register(@Body() b: RegisterDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.send(res, await this.auth.register(b.email, b.password, b.inviteCode, req.ip));
  }

  @Public() @SkipCsrf() @AuthThrottle() @HttpCode(200)
  @Post('auth/login')
  @ApiOkResponse({ type: SessionView })
  async login(@Body() b: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.send(res, await this.auth.login(b.email, b.password, req.ip));
  }

  @Public() @AuthThrottle() @HttpCode(200) @ApiSecurity('csrf')
  @Post('auth/refresh')
  @ApiOkResponse({ type: SessionView })
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    try {
      return this.send(res, await this.auth.refresh(readCookie(req, REFRESH_COOKIE), req.ip));
    } catch (e) {
      clearSessionCookies(res, this.secure());
      throw e;
    }
  }

  @ApiCookieAuth() @ApiSecurity('csrf') @HttpCode(204)
  @Post('auth/logout')
  @ApiNoContentResponse()
  async logout(@CurrentUser() u: AuthUser, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(u.id, readCookie(req, REFRESH_COOKIE), req.ip);
    clearSessionCookies(res, this.secure());
  }

  @ApiCookieAuth()
  @Get('me')
  @ApiOkResponse({ type: UserView })
  me(@CurrentUser() u: AuthUser) {
    return this.auth.me(u.id);
  }
}
