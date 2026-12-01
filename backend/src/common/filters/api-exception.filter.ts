import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { ApiException, type ApiErrorBody } from '../exceptions/api.exception';

const DEFAULT_CODES: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'BAD_REQUEST',
  [HttpStatus.UNAUTHORIZED]: 'UNAUTHORIZED',
  [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.CONFLICT]: 'CONFLICT',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'UNPROCESSABLE_ENTITY',
  [HttpStatus.TOO_MANY_REQUESTS]: 'THROTTLED',
  [HttpStatus.BAD_GATEWAY]: 'BAD_GATEWAY',
  [HttpStatus.SERVICE_UNAVAILABLE]: 'SERVICE_UNAVAILABLE',
  [HttpStatus.GATEWAY_TIMEOUT]: 'GATEWAY_TIMEOUT',
  [HttpStatus.INTERNAL_SERVER_ERROR]: 'INTERNAL_SERVER_ERROR',
};

/**
 * Normalizes all error responses into `{ statusCode, code, message }`.
 * Deliberately never logs request headers, bodies, or raw third-party payloads
 * so BYOK API keys and credentials cannot leak into logs.
 */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request & { requestId?: string }>();
    const requestId = req?.requestId ?? 'unknown';

    if (exception instanceof ThrottlerException) {
      const body: ApiErrorBody = {
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        code: 'THROTTLED',
        message: 'Too many requests, please try again later',
      };
      res.status(HttpStatus.TOO_MANY_REQUESTS).json(body);
      return;
    }

    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();

      // Never leak internal error details on generic 500s.
      if (
        statusCode === Number(HttpStatus.INTERNAL_SERVER_ERROR) &&
        !(exception instanceof ApiException)
      ) {
        this.logger.error(
          `[${requestId}] HTTP 500 (${exception.name}) on ${req?.method ?? '?'} ${req?.path ?? '?'}`,
          exception.stack,
        );
        const body: ApiErrorBody = {
          statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Internal server error',
        };
        res.status(HttpStatus.INTERNAL_SERVER_ERROR).json(body);
        return;
      }

      const raw = exception.getResponse();

      let code = DEFAULT_CODES[statusCode] ?? 'HTTP_ERROR';
      let message = exception.message;

      if (typeof raw === 'string') {
        message = raw;
      } else if (raw && typeof raw === 'object') {
        const record = raw as Record<string, unknown>;
        const hasExplicitCode =
          typeof record.code === 'string' && record.code.length > 0;
        if (hasExplicitCode) {
          code = record.code as string;
        }
        if (typeof record.message === 'string') {
          message = record.message;
        } else if (Array.isArray(record.message)) {
          if (
            !hasExplicitCode &&
            statusCode === Number(HttpStatus.BAD_REQUEST)
          ) {
            code = 'VALIDATION_FAILED';
          }
          message = record.message.map((item) => String(item)).join('; ');
        }
      }

      const body: ApiErrorBody = { statusCode, code, message };
      res.status(statusCode).json(body);
      return;
    }

    // Log only high-level metadata + stack (no request headers, body, or raw SDK payloads).
    const errorName =
      exception instanceof Error ? exception.name : 'UnknownError';
    const stack = exception instanceof Error ? exception.stack : undefined;
    this.logger.error(
      `[${requestId}] Unhandled ${errorName} on ${req?.method ?? '?'} ${req?.path ?? '?'}`,
      stack,
    );

    const body: ApiErrorBody = {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Internal server error',
    };
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json(body);
  }
}
