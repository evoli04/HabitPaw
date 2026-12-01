import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ApiException } from '../../common/exceptions/api.exception';
import { LoginAttemptTracker } from '../login-attempt.tracker';

/**
 * Enforces per-email failed-login lockout (429 TOO_MANY_ATTEMPTS + Retry-After)
 * before running password verification.
 */
@Injectable()
export class LoginAttemptGuard implements CanActivate {
  constructor(private readonly tracker: LoginAttemptTracker) {}

  canActivate(context: ExecutionContext): boolean {
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();

    const body = req.body as { email?: unknown } | undefined;
    if (body && typeof body.email === 'string') {
      const retryAfterSeconds = this.tracker.checkBlocked(body.email);
      if (retryAfterSeconds !== null) {
        res.setHeader('Retry-After', String(retryAfterSeconds));
        throw new ApiException(
          HttpStatus.TOO_MANY_REQUESTS,
          'TOO_MANY_ATTEMPTS',
          'Too many failed login attempts, please try again later',
        );
      }
    }

    return true;
  }
}
