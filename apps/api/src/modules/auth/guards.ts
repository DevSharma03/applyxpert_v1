import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ACCESS_COOKIE, CSRF_COOKIE, CSRF_HEADER } from './auth.constants.js';
import type { AuthedRequest, Role } from './auth.types.js';
import { AuthService } from './auth.service.js';
import { safeEqual } from './crypto.js';
import { readCookie } from './cookies.js';
import { IS_PUBLIC, problem, ROLES, SKIP_CSRF } from './decorators.js';

const flag = (r: Reflector, key: string, ctx: ExecutionContext) => r.getAllAndOverride<boolean | undefined>(key, [ctx.getHandler(), ctx.getClass()]);

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, @Inject(AuthService) private readonly auth: AuthService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (flag(this.reflector, IS_PUBLIC, ctx)) return true;
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const token = readCookie(req, ACCESS_COOKIE);
    const user = token ? await this.auth.verifyAccess(token) : null;
    if (!user) throw problem(401, 'unauthorized', 'Authentication required');
    req.user = user;
    return true;
  }
}

/** Double-submit: header must equal the (JS-readable) csrf cookie on every mutating call. */
@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || flag(this.reflector, SKIP_CSRF, ctx)) return true;
    const c = readCookie(req, CSRF_COOKIE);
    const h = req.headers[CSRF_HEADER];
    if (!c || typeof h !== 'string' || !safeEqual(c, h)) throw problem(403, 'csrf_failed', 'Invalid CSRF token');
    return true;
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, @Inject(AuthService) private readonly auth: AuthService) {}

  // Role is re-read from the DB (not the 15-min JWT) so demoted or deleted users lose access at once.
  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES, [ctx.getHandler(), ctx.getClass()]);
    if (!roles?.length) return true;
    const u = ctx.switchToHttp().getRequest<AuthedRequest>().user;
    const live = u ? await this.auth.liveRole(u.id) : null;
    if (!u || !live) throw problem(401, 'unauthorized', 'Authentication required');
    if (!roles.includes(live)) throw problem(403, 'forbidden', 'Insufficient permissions');
    u.role = live;
    return true;
  }
}
