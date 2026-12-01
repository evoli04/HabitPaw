import { Injectable } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerRequest } from '@nestjs/throttler';

/**
 * Global rate limiter. Enforces only the `default` throttler; the `ai`
 * throttler is applied exclusively by `AiThrottlerGuard` on AI endpoints.
 */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected override handleRequest(
    requestProps: ThrottlerRequest,
  ): Promise<boolean> {
    if (requestProps.throttler.name === 'ai') {
      return Promise.resolve(true);
    }
    return super.handleRequest(requestProps);
  }
}
