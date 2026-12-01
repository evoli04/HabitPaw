import { Injectable } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerRequest } from '@nestjs/throttler';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';

/**
 * Rate limiter for AI endpoints: keys by authenticated `user.id` so mobile
 * users sharing CGNAT/Wi-Fi IPs do not throttle each other, falling back to
 * client IP when unauthenticated.
 */
@Injectable()
export class AiThrottlerGuard extends ThrottlerGuard {
  /** Only the named `ai` throttler is enforced here; `default` is global. */
  protected override handleRequest(
    requestProps: ThrottlerRequest,
  ): Promise<boolean> {
    if (requestProps.throttler.name !== 'ai') {
      return Promise.resolve(true);
    }
    return super.handleRequest(requestProps);
  }

  protected override getTracker(req: Record<string, any>): Promise<string> {
    const user = req.user as AuthenticatedUser | undefined;
    if (user?.id) {
      return Promise.resolve(`user:${user.id}`);
    }
    const ip =
      (typeof req.ip === 'string' && req.ip.length > 0 && req.ip) ||
      (req.socket as { remoteAddress?: string } | undefined)?.remoteAddress ||
      'unknown';
    return Promise.resolve(`ip:${ip}`);
  }
}
