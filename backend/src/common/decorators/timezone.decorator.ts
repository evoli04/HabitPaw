import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

export const HEADER_TIMEZONE = 'x-timezone';

/**
 * Validates and resolves an IANA timezone name from request headers,
 * falling back to `'UTC'` when missing or invalid.
 */
export function resolveTimezone(
  headers: Record<string, string | string[] | undefined>,
): string {
  const raw = headers[HEADER_TIMEZONE];
  if (typeof raw !== 'string') {
    return 'UTC';
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return 'UTC';
  }
  if (trimmed.toUpperCase() === 'UTC') {
    return 'UTC';
  }

  try {
    new Intl.DateTimeFormat('en-US', { timeZone: trimmed });
    return trimmed;
  } catch {
    return 'UTC';
  }
}

export const UserTimezone = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const request = ctx.switchToHttp().getRequest<Request>();
    return resolveTimezone(request.headers);
  },
);
