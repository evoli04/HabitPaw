import { Injectable, OnModuleDestroy } from '@nestjs/common';

interface AttemptBucket {
  count: number;
  resetAt: number;
}

export const LOGIN_ATTEMPT_MAX_FAILURES = 10;
export const LOGIN_ATTEMPT_WINDOW_MS = 15 * 60_000;
const MAX_BUCKETS = 10_000;

/**
 * Per-account (normalized email) in-memory failed login attempt tracker.
 * Used alongside `AuthThrottlerGuard` (per-IP) to mitigate distributed
 * credential stuffing across IPs while keeping unknown and existing emails
 * indistinguishable.
 */
@Injectable()
export class LoginAttemptTracker implements OnModuleDestroy {
  private readonly buckets = new Map<string, AttemptBucket>();

  checkBlocked(rawEmail: string, now = Date.now()): number | null {
    const key = rawEmail.trim().toLowerCase();
    if (!key) return null;

    const bucket = this.buckets.get(key);
    if (!bucket) return null;

    if (bucket.resetAt <= now) {
      this.buckets.delete(key);
      return null;
    }

    if (bucket.count >= LOGIN_ATTEMPT_MAX_FAILURES) {
      return Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    }

    return null;
  }

  recordFailure(rawEmail: string, now = Date.now()): void {
    const key = rawEmail.trim().toLowerCase();
    if (!key) return;

    if (this.buckets.size > MAX_BUCKETS) {
      this.pruneExpired(now);
    }

    const existing = this.buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      this.buckets.set(key, {
        count: 1,
        resetAt: now + LOGIN_ATTEMPT_WINDOW_MS,
      });
      return;
    }

    existing.count += 1;
  }

  reset(rawEmail: string): void {
    const key = rawEmail.trim().toLowerCase();
    if (!key) return;
    this.buckets.delete(key);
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
