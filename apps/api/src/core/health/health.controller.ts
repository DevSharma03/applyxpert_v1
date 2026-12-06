import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../../modules/auth/decorators.js';

// Contract kept for infra/stub/probe.js and the compose healthcheck: GET /healthz -> 200.
// /readyz gains DB + Redis checks when T-004 / queues land.
@ApiTags('health')
@Public()
@SkipThrottle()
@Controller()
export class HealthController {
  @Get('healthz')
  @ApiOkResponse({ description: 'Process is up' })
  healthz() {
    return { status: 'ok' };
  }

  @Get('readyz')
  @ApiOkResponse({ description: 'Dependencies are ready' })
  readyz() {
    return { status: 'ok', checks: {} };
  }
}
