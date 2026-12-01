import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

const logger = new Logger('RequestTiming');
const REQUEST_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;

export interface RequestWithContext extends Request {
  requestId?: string;
  user?: { id?: string };
}

export interface RequestLoggingOptions {
  enabled: boolean;
  logFormat: 'text' | 'json';
}

export function resolveRequestId(rawHeader: unknown): string {
  if (typeof rawHeader === 'string' && REQUEST_ID_PATTERN.test(rawHeader)) {
    return rawHeader;
  }
  return randomUUID();
}

/**
 * Assigns `X-Request-Id` to every request/response and optionally logs
 * access/timing lines (plain text or single-line JSON).
 *
 * Registered as Express middleware (not a Nest interceptor) so total duration
 * includes JwtAuthGuard / JwtStrategy.validate().
 *
 * Intentionally logs only metadata (method, path without query string, status,
 * durationMs, requestId, optional userId) — never request headers or bodies
 * (which carry `Authorization` tokens and BYOK `X-LLM-*` headers).
 */
export function createRequestTimingMiddleware(options: RequestLoggingOptions) {
  return (req: Request, res: Response, next: NextFunction) => {
    const requestId = resolveRequestId(req.headers['x-request-id']);
    (req as RequestWithContext).requestId = requestId;
    res.setHeader('X-Request-Id', requestId);

    if (!options.enabled) {
      next();
      return;
    }

    const start = process.hrtime.bigint();
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - start) / 1e6;
      const rawUrl = req.originalUrl ?? req.url ?? '';
      const pathOnly = rawUrl.split('?')[0];

      if (options.logFormat === 'json') {
        const entry: Record<string, unknown> = {
          ts: new Date().toISOString(),
          requestId,
          method: req.method,
          path: pathOnly,
          status: res.statusCode,
          durationMs: Number(ms.toFixed(1)),
        };
        const userId = (req as RequestWithContext).user?.id;
        if (userId) {
          entry.userId = userId;
        }
        logger.log(JSON.stringify(entry));
        return;
      }

      logger.log(
        `${req.method} ${pathOnly} ${res.statusCode} ${ms.toFixed(1)}ms`,
      );
    });
    next();
  };
}

export const requestTimingMiddleware = createRequestTimingMiddleware({
  enabled: true,
  logFormat: 'text',
});
