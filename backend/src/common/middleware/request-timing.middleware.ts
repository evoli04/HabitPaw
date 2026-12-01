import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

const logger = new Logger('RequestTiming');

/**
 * Logs total wall-clock time per request. Registered as Express middleware (not a
 * Nest interceptor) on purpose: interceptors run *after* guards, so they would miss
 * the time spent in JwtAuthGuard / JwtStrategy.validate().
 *
 * Intentionally logs only method, path (without query string), status code, and
 * duration — never request headers or bodies (which carry auth tokens and BYOK
 * `X-LLM-Api-Key` headers).
 */
export function requestTimingMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    const rawUrl = req.originalUrl ?? req.url ?? '';
    const pathOnly = rawUrl.split('?')[0];
    logger.log(
      `${req.method} ${pathOnly} ${res.statusCode} ${ms.toFixed(1)}ms`,
    );
  });
  next();
}
