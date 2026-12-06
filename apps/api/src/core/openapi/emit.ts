// `pnpm -F api openapi:emit` -> apps/api/openapi.json (consumed by T-007). Needs no real env or services.
const dummy = 'x'.repeat(40);
for (const k of ['APP_MASTER_KEY', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'INTERNAL_API_TOKEN']) process.env[k] ??= `${k}-${dummy}`;
process.env.APP_PUBLIC_URL ??= 'http://localhost:3000';
process.env.DATABASE_URL ??= 'postgresql://x:x@127.0.0.1:1/x';
process.env.LOG_LEVEL = 'silent';

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../../app.module.js';
import { configureApp } from '../../app.setup.js';
import { buildDocument } from './openapi.js';

async function main() {
  const app = await NestFactory.create(AppModule, { logger: false });
  configureApp(app);
  await app.init();
  writeFileSync(fileURLToPath(new URL('../../../openapi.json', import.meta.url)), JSON.stringify(buildDocument(app), null, 2) + '\n');
  await app.close();
}
void main();
