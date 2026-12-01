import { HttpException, HttpStatus } from '@nestjs/common';

export interface ApiErrorBody {
  statusCode: number;
  code: string;
  message: string;
}

export class ApiException extends HttpException {
  constructor(statusCode: HttpStatus | number, code: string, message: string) {
    const body: ApiErrorBody = { statusCode, code, message };
    super(body, statusCode);
  }
}
