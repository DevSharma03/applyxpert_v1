import { createParamDecorator, type ExecutionContext, HttpException, SetMetadata } from '@nestjs/common';
import type { AuthedRequest, AuthUser, Role } from './auth.types.js';

export const IS_PUBLIC = 'auth:public';
export const SKIP_CSRF = 'auth:skipCsrf';
export const ROLES = 'auth:roles';
export const AUTH_THROTTLE = 'auth:throttle';

/** Skips the global JwtAuthGuard. Use only for entry points and health. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** Skips CSRF: only for calls made before a session exists (register, login). */
export const SkipCsrf = () => SetMetadata(SKIP_CSRF, true);
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);
/** Opts a route into the stricter AUTH_RATE_LIMIT_PER_MIN throttler. */
export const AuthThrottle = () => SetMetadata(AUTH_THROTTLE, true);

/** Authenticated user from the verified JWT. Pass its id into every repo call (R9). */
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  const u = ctx.switchToHttp().getRequest<AuthedRequest>().user;
  if (!u) throw problem(401, 'unauthorized', 'Authentication required');
  return u;
});

export const problem = (status: number, code: string, message: string) => new HttpException({ code, message }, status);
