import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';

const CODES: Record<number, string> = {
  400: 'bad_request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not_found',
  405: 'method_not_allowed',
  409: 'conflict',
  413: 'payload_too_large',
  415: 'unsupported_media_type',
  422: 'unprocessable',
  429: 'rate_limited',
};

/** RFC 7807 body. Never contains stack traces or raw exception messages for 5xx. */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly log = new Logger('ProblemFilter');

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const req = http.getRequest<Request & { id?: string }>();
    const res = http.getResponse<Response>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'internal_error';
    let detail: string | undefined;
    let errors: string[] | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      const obj = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
      if (Array.isArray(obj.message)) {
        errors = obj.message.map(String);
        code = 'validation_failed';
        detail = 'Request validation failed';
      } else {
        code = typeof obj.code === 'string' ? obj.code : (CODES[status] ?? 'error');
        if (status < 500) detail = typeof obj.message === 'string' ? obj.message : typeof body === 'string' ? body : undefined;
      }
      if (status === 429) detail = 'Too many requests';
    } else {
      // body-parser / http-errors style (e.g. 413, malformed JSON)
      const e = exception as { status?: unknown; statusCode?: unknown };
      const s = typeof e?.status === 'number' ? e.status : e?.statusCode;
      if (typeof s === 'number' && s >= 400 && s < 500) {
        status = s;
        code = CODES[s] ?? 'bad_request';
      }
    }

    const requestId = req.id;
    if (status >= 500) this.log.error({ err: exception instanceof Error ? exception.name : 'unknown', request_id: requestId }, 'unhandled error');

    const title = HttpStatus[status]?.toString().split('_').map((w) => w[0] + w.slice(1).toLowerCase()).join(' ') ?? 'Error';
    res.status(status).type('application/problem+json').json({
      type: 'about:blank',
      title,
      status,
      code,
      ...(detail ? { detail } : {}),
      ...(errors ? { errors } : {}),
      instance: req.originalUrl?.split('?')[0],
      request_id: requestId,
    });
  }
}
