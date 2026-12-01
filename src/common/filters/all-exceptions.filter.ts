import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  BadRequestException,
  ValidationPipe,
  ValidationError,
} from '@nestjs/common';
import { Response } from 'express';
import { ApiResponse, ApiStatus } from '../interfaces/api-response.interface';
import { v4 as uuidv4 } from 'uuid';

const ERROR_CODE_NAMES: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'BAD_REQUEST',
  [HttpStatus.UNAUTHORIZED]: 'UNAUTHORIZED',
  [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.CONFLICT]: 'CONFLICT',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'VALIDATION_ERROR',
  [HttpStatus.INTERNAL_SERVER_ERROR]: 'INTERNAL_ERROR',
  [HttpStatus.SERVICE_UNAVAILABLE]: 'SERVICE_UNAVAILABLE',
};

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest();

    const requestId = (request as any).requestId || uuidv4();
    const timestamp = new Date().toISOString();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'An internal error occurred';
    let errors: Record<string, string[]> | undefined;
    let errorCode = ERROR_CODE_NAMES[HttpStatus.INTERNAL_SERVER_ERROR];

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
        const resp = exceptionResponse as Record<string, any>;
        message = resp.message || exception.message;

        if (Array.isArray(resp.message)) {
          // Validation pipe error format
          errors = this.formatValidationErrors(resp.message);
        }
      } else if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
      }

      errorCode = ERROR_CODE_NAMES[status] || 'UNKNOWN_ERROR';
    } else if (exception instanceof Error) {
      message = exception.message;
      errorCode = 'INTERNAL_ERROR';
    }

    const apiResponse: ApiResponse = {
      status: 'error',
      message,
      errors,
      meta: {
        requestId,
        timestamp,
      },
    };

    response.status(status).json(apiResponse);
  }

  private formatValidationErrors(messages: any[]): Record<string, string[]> {
    const errors: Record<string, string[]> = {};

    for (const msg of messages) {
      if (typeof msg === 'string') {
        // Simple array of strings - attach to _errors
        errors['_errors'] = errors['_errors'] || [];
        errors['_errors'].push(msg);
      } else if (typeof msg === 'object' && msg !== null) {
        const err = msg as Record<string, any>;
        const field = err.property || 'unknown';
        const constraints = err.constraints;

        if (constraints) {
          errors[field] = Object.values(constraints);
        } else {
          errors[field] = errors[field] || [];
          errors[field].push(typeof err.message === 'string' ? err.message : 'Invalid value');
        }
      }
    }

    return errors;
  }
}
