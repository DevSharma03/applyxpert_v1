import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import type { DestinationStream } from 'pino';
import { ENV, type Env } from '../config/env.js';
import { loggerParams } from './logging.js';

/** Override this provider in tests to capture log output. */
export const LOG_STREAM = Symbol('LOG_STREAM');

@Module({ providers: [{ provide: LOG_STREAM, useValue: undefined }], exports: [LOG_STREAM] })
class LogStreamModule {}

@Module({
  imports: [
    LoggerModule.forRootAsync({
      imports: [LogStreamModule],
      inject: [ENV, LOG_STREAM],
      useFactory: (env: Env, stream?: DestinationStream) => loggerParams(env, stream),
    }),
  ],
})
export class LoggingModule {}
