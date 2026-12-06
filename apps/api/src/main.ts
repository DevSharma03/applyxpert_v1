import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { loadEnv } from './core/config/env.js';

async function bootstrap() {
  const env = loadEnv(); // fails fast with a clear message; never prints values
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  configureApp(app);
  app.enableShutdownHooks();
  await app.listen(env.PORT, env.HOST);
}

bootstrap().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : 'boot failed');
  process.exit(1);
});
