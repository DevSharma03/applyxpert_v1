import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ConfigModule } from './core/config/config.module.js';
import { ENV, type Env } from './core/config/env.js';
import { ProblemFilter } from './core/errors/problem.filter.js';
import { HealthModule } from './core/health/health.module.js';
import { LoggingModule } from './core/logging/logging.module.js';
import { PrismaModule } from './db/prisma.module.js';
import { AUTH_THROTTLE } from './modules/auth/decorators.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { UPLOAD_THROTTLE } from './modules/resumes/upload-throttle.js';
import { ResumesModule } from './modules/resumes/resumes.module.js';
import { CsrfGuard, JwtAuthGuard, RolesGuard } from './modules/auth/guards.js';

@Module({
  imports: [
    ConfigModule,
    LoggingModule,
    ThrottlerModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: Env) => ({
        throttlers: [
          { name: 'default', ttl: 60_000, limit: env.RATE_LIMIT_PER_MIN },
          // stricter per-IP bucket, only on routes marked @AuthThrottle() (login/register/refresh)
          { name: 'auth', ttl: 60_000, limit: env.AUTH_RATE_LIMIT_PER_MIN, skipIf: (ctx) => !Reflect.getMetadata(AUTH_THROTTLE, ctx.getHandler()) },
          // uploads: per-IP bucket, only on routes marked @UploadThrottle()
          { name: 'upload', ttl: 60_000, limit: env.UPLOAD_RATE_LIMIT_PER_MIN, skipIf: (ctx) => !Reflect.getMetadata(UPLOAD_THROTTLE, ctx.getHandler()) },
        ],
      }),
    }),
    PrismaModule,
    AuthModule,
    ResumesModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: ProblemFilter },
    // order matters: throttle, authenticate, CSRF, then role check
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
