import { Reflector } from '@nestjs/core';
import type {
  ThrottlerModuleOptions,
  ThrottlerStorage,
} from '@nestjs/throttler';
import { AiThrottlerGuard } from './ai-throttler.guard';

class TestableAiThrottlerGuard extends AiThrottlerGuard {
  exposeGetTracker(req: Record<string, unknown>): Promise<string> {
    return this.getTracker(req);
  }
}

describe('AiThrottlerGuard', () => {
  const options: ThrottlerModuleOptions = {
    throttlers: [{ name: 'ai', ttl: 60_000, limit: 5 }],
  };
  const guard = new TestableAiThrottlerGuard(
    options,
    {} as ThrottlerStorage,
    new Reflector(),
  );

  it('tracks authenticated requests by user.id', async () => {
    await expect(
      guard.exposeGetTracker({
        user: { id: 'user-123', email: 'ada@example.com' },
        ip: '1.2.3.4',
      }),
    ).resolves.toBe('user:user-123');
  });

  it('falls back to client IP when req.user is absent', async () => {
    await expect(guard.exposeGetTracker({ ip: '198.51.100.42' })).resolves.toBe(
      'ip:198.51.100.42',
    );
  });
});
