import {
  LOGIN_ATTEMPT_MAX_FAILURES,
  LOGIN_ATTEMPT_WINDOW_MS,
  LoginAttemptTracker,
} from './login-attempt.tracker';

describe('LoginAttemptTracker', () => {
  it('blocks after 10 failed attempts for the same normalized email and clears after reset or window expiry', () => {
    const tracker = new LoginAttemptTracker();
    const t0 = 1_700_000_000_000;

    for (let i = 0; i < LOGIN_ATTEMPT_MAX_FAILURES; i += 1) {
      expect(tracker.checkBlocked('Ada@Example.com', t0)).toBeNull();
      tracker.recordFailure('  ada@example.com ', t0 + i * 1000);
    }

    const retryAfter = tracker.checkBlocked('ADA@example.com', t0 + 15_000);
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(
      Math.ceil(LOGIN_ATTEMPT_WINDOW_MS / 1000),
    );

    // Unrelated email is unaffected
    expect(tracker.checkBlocked('other@example.com', t0 + 15_000)).toBeNull();

    // Window expiry unblocks
    expect(
      tracker.checkBlocked('ada@example.com', t0 + LOGIN_ATTEMPT_WINDOW_MS + 1),
    ).toBeNull();

    // Reset clears counter
    for (let i = 0; i < LOGIN_ATTEMPT_MAX_FAILURES; i += 1) {
      tracker.recordFailure('ada@example.com', t0);
    }
    expect(tracker.checkBlocked('ada@example.com', t0 + 1000)).not.toBeNull();
    tracker.reset('ADA@Example.COM');
    expect(tracker.checkBlocked('ada@example.com', t0 + 1000)).toBeNull();
  });
});
