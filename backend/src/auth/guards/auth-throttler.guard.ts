import {
  CanActivate,
  ExecutionContext,
  Injectable,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerException } from '@nestjs/throttler';
import type { Request, Response } from 'express';

interface Bucket {
  count: number;
  resetAt: number;
}

const MAX_BUCKETS = 10_000;

/**
 * Per-IP fixed-window rate limiter dedicated to auth endpoints
 * (`register`, `login`, `refresh`).
 *
 * Kept separate from `@nestjs/throttler`'s global `ThrottlerModule` so it never
 * conflicts with `AiModule`'s throttler configuration, and throws
 * `ThrottlerException` so `ApiExceptionFilter` returns `429 THROTTLED`.
 */
@Injectable()
export class AuthThrottlerGuard implements CanActivate, OnModuleDestroy {
  private readonly buckets = new Map<string, Bucket>();
  private readonly limit: number;
  private readonly ttlMs: number;

  constructor(configService: ConfigService) {
    this.limit = configService.get<number>('AUTH_THROTTLE_LIMIT', 10);
    this.ttlMs = configService.get<number>('AUTH_THROTTLE_TTL_MS', 60_000);
  }

  canActivate(context: ExecutionContext): boolean {
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();

    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const key = `${context.getHandler().name}:${ip}`;
    const now = Date.now();

    if (this.buckets.size > MAX_BUCKETS) {
      this.pruneExpired(now);
    }

    let bucket = this.buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + this.ttlMs };
      this.buckets.set(key, bucket);
    }

    bucket.count += 1;
    const resetSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));

    res.setHeader('X-RateLimit-Limit', String(this.limit));
    res.setHeader(
      'X-RateLimit-Remaining',
      String(Math.max(0, this.limit - bucket.count)),
    );
    res.setHeader('X-RateLimit-Reset', String(resetSeconds));

    if (bucket.count > this.limit) {
      res.setHeader('Retry-After', String(resetSeconds));
      throw new ThrottlerException();
    }

    return true;
  }

  onModuleDestroy(): void {
    this.buckets.clear();
  }

  private pruneExpired(now: number): void {
    for (const [key, bucket] of this.buckets.entries()) {
      if (bucket.resetAt <= now) {
        this.buckets.delete(key);
      }
    }
  }
}
