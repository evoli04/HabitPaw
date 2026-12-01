import {
  ArgumentsHost,
  BadRequestException,
  HttpStatus,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { ApiException } from '../exceptions/api.exception';
import { createValidationPipe } from '../pipes/validation.pipe';
import { ApiExceptionFilter } from './api-exception.filter';

function createMockHost(method = 'POST', path = '/api/auth/login') {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const host = {
    switchToHttp: () => ({
      getResponse: () => ({ status }),
      getRequest: () => ({
        method,
        path,
        headers: { 'x-llm-api-key': 'sk-super-secret-key-never-log' },
      }),
    }),
  } as unknown as ArgumentsHost;

  return { host, status, json };
}

describe('ApiExceptionFilter', () => {
  let filter: ApiExceptionFilter;
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    filter = new ApiExceptionFilter();
    errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  it('passes through ApiException statusCode, code, and message', () => {
    const { host, status, json } = createMockHost();
    filter.catch(
      new ApiException(
        HttpStatus.CONFLICT,
        'EMAIL_TAKEN',
        'Email is already registered',
      ),
      host,
    );

    expect(status).toHaveBeenCalledWith(409);
    expect(json).toHaveBeenCalledWith({
      statusCode: 409,
      code: 'EMAIL_TAKEN',
      message: 'Email is already registered',
    });
  });

  it('maps createValidationPipe errors to 400 VALIDATION_FAILED', () => {
    const pipe = createValidationPipe();
    const factory = (
      pipe as unknown as {
        exceptionFactory: (errors: unknown[]) => ApiException;
      }
    ).exceptionFactory;

    const exception = factory([
      {
        property: 'email',
        constraints: { isEmail: 'email must be an email' },
        children: [],
      },
      {
        property: 'password',
        constraints: { minLength: 'password must be longer than 8 characters' },
        children: [],
      },
    ]);

    const { host, status, json } = createMockHost();
    filter.catch(exception, host);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({
      statusCode: 400,
      code: 'VALIDATION_FAILED',
      message:
        'email must be an email; password must be longer than 8 characters',
    });
  });

  it('maps default Nest ValidationPipe BadRequestException arrays to 400 VALIDATION_FAILED', () => {
    const { host, status, json } = createMockHost();
    filter.catch(
      new BadRequestException([
        'email must be an email',
        'name should not be empty',
      ]),
      host,
    );

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({
      statusCode: 400,
      code: 'VALIDATION_FAILED',
      message: 'email must be an email; name should not be empty',
    });
  });

  it('maps plain string BadRequestException to 400 BAD_REQUEST', () => {
    const { host, status, json } = createMockHost();
    filter.catch(new BadRequestException('Insufficient balance'), host);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({
      statusCode: 400,
      code: 'BAD_REQUEST',
      message: 'Insufficient balance',
    });
  });

  it('maps ThrottlerException to 429 THROTTLED', () => {
    const { host, status, json } = createMockHost();
    filter.catch(new ThrottlerException(), host);

    expect(status).toHaveBeenCalledWith(429);
    expect(json).toHaveBeenCalledWith({
      statusCode: 429,
      code: 'THROTTLED',
      message: 'Too many requests, please try again later',
    });
  });

  it('maps NotFoundException to 404 NOT_FOUND and UnauthorizedException to 401 UNAUTHORIZED', () => {
    const notFound = createMockHost('GET', '/api/habits/123');
    filter.catch(new NotFoundException('Habit not found'), notFound.host);
    expect(notFound.status).toHaveBeenCalledWith(404);
    expect(notFound.json).toHaveBeenCalledWith({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'Habit not found',
    });

    const unauth = createMockHost('GET', '/api/auth/me');
    filter.catch(new UnauthorizedException(), unauth.host);
    expect(unauth.status).toHaveBeenCalledWith(401);
    expect(unauth.json).toHaveBeenCalledWith({
      statusCode: 401,
      code: 'UNAUTHORIZED',
      message: 'Unauthorized',
    });
  });

  it('masks unhandled Error as 500 INTERNAL_SERVER_ERROR without leaking internals or headers', () => {
    const { host, status, json } = createMockHost('POST', '/api/ai/test');
    filter.catch(
      new Error('SENSITIVE_DB_URL=postgres://secret:pw@host/db'),
      host,
    );

    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith({
      statusCode: 500,
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Internal server error',
    });

    const firstCall = errorSpy.mock.calls[0] as unknown[] | undefined;
    const logged = typeof firstCall?.[0] === 'string' ? firstCall[0] : '';
    const stack = typeof firstCall?.[1] === 'string' ? firstCall[1] : '';
    expect(logged).toContain('[unknown]');
    expect(logged).not.toContain('SENSITIVE_DB_URL');
    expect(logged).not.toContain('sk-super-secret-key');
    expect(stack).toContain('Error: SENSITIVE_DB_URL');
    expect(JSON.stringify(json.mock.calls)).not.toContain('SENSITIVE_DB_URL');
  });

  it('includes requestId and stack in 500 error log without exposing stack in JSON body', () => {
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const host = {
      switchToHttp: () => ({
        getResponse: () => ({ status }),
        getRequest: () => ({
          method: 'GET',
          path: '/api/crash',
          requestId: 'req-crash-9999',
          headers: {},
        }),
      }),
    } as unknown as ArgumentsHost;

    filter.catch(new Error('Boom'), host);

    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith({
      statusCode: 500,
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Internal server error',
    });
    const call = errorSpy.mock.calls[0] as [string, string];
    expect(call[0]).toContain('[req-crash-9999]');
    expect(call[1]).toContain('Error: Boom');
  });

  it('masks generic InternalServerErrorException without leaking details', () => {
    const { host, status, json } = createMockHost();
    filter.catch(
      new InternalServerErrorException('raw sql error with credentials'),
      host,
    );

    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith({
      statusCode: 500,
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Internal server error',
    });
  });
});
