import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import {
  createRequestTimingMiddleware,
  resolveRequestId,
} from './request-timing.middleware';

function createMockReqRes(
  overrides: {
    method?: string;
    originalUrl?: string;
    headers?: Record<string, string>;
    body?: unknown;
    user?: { id: string };
  } = {},
) {
  const responseHeaders: Record<string, string> = {};
  let finishCb: (() => void) | undefined;

  const req = {
    method: overrides.method ?? 'GET',
    originalUrl: overrides.originalUrl ?? '/api/habits?foo=secret',
    url: overrides.originalUrl ?? '/api/habits?foo=secret',
    headers: overrides.headers ?? {},
    body: overrides.body,
    user: overrides.user,
  } as unknown as Request;

  const res = {
    statusCode: 200,
    setHeader: jest.fn((name: string, value: string) => {
      responseHeaders[name.toLowerCase()] = value;
    }),
    on: jest.fn((event: string, cb: () => void) => {
      if (event === 'finish') finishCb = cb;
    }),
  } as unknown as Response;

  const next: NextFunction = jest.fn();

  return {
    req,
    res,
    next,
    responseHeaders,
    triggerFinish: () => finishCb?.(),
  };
}

describe('requestTimingMiddleware', () => {
  let logSpy: jest.SpyInstance;

  beforeEach(() => {
    logSpy = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('reuses valid X-Request-Id and generates UUID when missing or invalid', () => {
    expect(resolveRequestId('req-1234-ABCD')).toBe('req-1234-ABCD');
    expect(resolveRequestId('short')).toMatch(/^[0-9a-f-]{36}$/);
    expect(resolveRequestId('bad id with spaces!')).toMatch(/^[0-9a-f-]{36}$/);
    expect(resolveRequestId(undefined)).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('sets X-Request-Id on response even when logging is disabled', () => {
    const middleware = createRequestTimingMiddleware({
      enabled: false,
      logFormat: 'json',
    });
    const { req, res, next, responseHeaders } = createMockReqRes({
      headers: { 'x-request-id': 'client-req-123456' },
    });

    middleware(req, res, next);

    expect(responseHeaders['x-request-id']).toBe('client-req-123456');
    expect(next).toHaveBeenCalledTimes(1);
    expect(logSpy).not.toHaveBeenCalled();
  });

  it('logs single-line JSON without query strings, headers, Authorization, or X-LLM-* secrets', () => {
    const middleware = createRequestTimingMiddleware({
      enabled: true,
      logFormat: 'json',
    });
    const secretJwt = 'Bearer super-secret-jwt-token-999';
    const secretByok = 'sk-byok-secret-key-never-log-12345';
    const { req, res, next, responseHeaders, triggerFinish } = createMockReqRes(
      {
        method: 'POST',
        originalUrl: '/api/ai/habit-suggestions?secretParam=doNotLog',
        headers: {
          'x-request-id': 'req-json-test-0001',
          authorization: secretJwt,
          'x-llm-api-key': secretByok,
          'x-llm-provider': 'openai',
          'x-llm-model': 'gpt-4o',
          cookie: 'session=secret-cookie',
        },
        body: { goal: 'sensitive body goal' },
        user: { id: 'user-uuid-42' },
      },
    );

    middleware(req, res, next);
    triggerFinish();

    expect(responseHeaders['x-request-id']).toBe('req-json-test-0001');
    expect(logSpy).toHaveBeenCalledTimes(1);

    const logged = (logSpy.mock.calls[0] as [string])[0];
    expect(logged).not.toContain('\n');
    expect(logged).not.toContain(secretJwt);
    expect(logged).not.toContain(secretByok);
    expect(logged).not.toContain('doNotLog');
    expect(logged).not.toContain('secret-cookie');
    expect(logged).not.toContain('sensitive body goal');

    const parsed = JSON.parse(logged) as Record<string, unknown>;
    expect(parsed).toMatchObject({
      requestId: 'req-json-test-0001',
      method: 'POST',
      path: '/api/ai/habit-suggestions',
      status: 200,
      userId: 'user-uuid-42',
    });
    expect(typeof parsed.ts).toBe('string');
    expect(typeof parsed.durationMs).toBe('number');
  });

  it('logs plain text format when LOG_FORMAT=text', () => {
    const middleware = createRequestTimingMiddleware({
      enabled: true,
      logFormat: 'text',
    });
    const { req, res, next, triggerFinish } = createMockReqRes({
      method: 'GET',
      originalUrl: '/api/habits?a=1',
    });

    middleware(req, res, next);
    triggerFinish();

    expect(logSpy).toHaveBeenCalledTimes(1);
    const logged = (logSpy.mock.calls[0] as [string])[0];
    expect(logged).toMatch(/^GET \/api\/habits 200 \d+\.\dms$/);
  });
});
