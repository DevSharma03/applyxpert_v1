import { type INestApplication, ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { ENV, type Env } from './core/config/env.js';
import { setupOpenApi } from './core/openapi/openapi.js';

/** Shared by main.ts, tests and the OpenAPI emitter. */
export function configureApp(app: INestApplication): void {
  const env = app.get<Env>(ENV);
  const express = app as NestExpressApplication;
  express.useLogger(app.get(Logger));
  express.disable('x-powered-by');
  express.set('trust proxy', 1); // behind the reverse proxy; needed for per-client throttling
  app.use(helmet());
  express.useBodyParser('json', { limit: env.BODY_LIMIT });
  express.useBodyParser('urlencoded', { limit: env.BODY_LIMIT, extended: true });
  app.setGlobalPrefix('api/v1', { exclude: ['healthz', 'readyz'] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  if (env.NODE_ENV !== 'production') setupOpenApi(app); // docs are public only outside production
}
