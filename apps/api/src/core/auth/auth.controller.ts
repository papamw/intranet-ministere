import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import { CONFIG, type AppConfig } from '../config/config.js';
import { AuthService, type RequestMeta } from './auth.service.js';
import { SESSION_COOKIE, type AuthContext, type AuthedRequest } from './auth.types.js';
import { AllowPasswordChange, Public } from './decorators.js';
import { changePasswordSchema, loginSchema, parseBody } from './schemas.js';
import { SessionService } from './session.service.js';
import { RateLimit } from '../security/rate-limit.js';

const metaOf = (req: AuthedRequest): RequestMeta => ({
  ipAddress: req.ip,
  userAgent: req.headers['user-agent'],
});

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  private profile(ctx: AuthContext) {
    return {
      ...ctx.user,
      roles: ctx.roles,
      permissions: ctx.permissions,
      csrfToken: this.sessions.csrfTokenFor(ctx.sessionId),
    };
  }

  @RateLimit({ name: 'login', max: 200, windowSeconds: 900 })
  @Public()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body() body: unknown,
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { identifier, password } = parseBody(loginSchema, body);
    const { token } = await this.auth.login(
      identifier,
      password,
      metaOf(req),
      req.cookies?.[SESSION_COOKIE],
    );
    res.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: this.config.cookieSecure,
      sameSite: 'lax',
      path: '/',
    });
    const ctx = await this.sessions.resolve(token);
    return this.profile(ctx!);
  }

  @Post('logout')
  @HttpCode(204)
  @AllowPasswordChange()
  async logout(@Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(req.cookies?.[SESSION_COOKIE], req.auth!, metaOf(req));
    res.clearCookie(SESSION_COOKIE, {
      httpOnly: true,
      secure: this.config.cookieSecure,
      sameSite: 'lax',
      path: '/',
    });
  }

  /** Profil de l'utilisateur connecté (EF-07), ses droits et son jeton CSRF. */
  @Get('me')
  @AllowPasswordChange()
  me(@Req() req: AuthedRequest) {
    return this.profile(req.auth!);
  }

  @RateLimit({ name: 'change-password', max: 10, windowSeconds: 900, by: 'account' })
  @Post('change-password')
  @HttpCode(204)
  @AllowPasswordChange()
  async changePassword(@Body() body: unknown, @Req() req: AuthedRequest) {
    const { currentPassword, newPassword } = parseBody(changePasswordSchema, body);
    await this.auth.changePassword(req.auth!, currentPassword, newPassword, metaOf(req));
  }
}
