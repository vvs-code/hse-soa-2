import { ExceptionFilter, Catch, ArgumentsHost, HttpException, Logger } from '@nestjs/common';
import { Response } from 'express';
import { BusinessException } from '../exceptions/business.exception';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    if (exception instanceof BusinessException) {
      const body = exception.getResponse();
      response.status(exception.getStatus()).json(body);
      return;
    }

    if (this.isOpenApiValidationError(exception)) {
      const err = exception as { status: number; errors: Array<{ path: string; message: string }> };
      response.status(400).json({
        error_code: 'VALIDATION_ERROR',
        message: 'Validation failed',
        details: {
          fields: err.errors.map((field) => ({
            path: field.path,
            message: field.message,
          })),
        },
      });
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const message = typeof body === 'string' ? body : (body as Record<string, unknown>).message;
      response.status(status).json({
        error_code: 'HTTP_ERROR',
        message,
        details: null,
      });
      return;
    }

    this.logger.error('Unhandled exception', exception instanceof Error ? exception.stack : exception);
    response.status(500).json({
      error_code: 'INTERNAL_ERROR',
      message: 'Internal server error',
      details: null,
    });
  }

  private isOpenApiValidationError(err: unknown): boolean {
    return (
      typeof err === 'object' &&
      err !== null &&
      'status' in err &&
      'errors' in err &&
      Array.isArray((err as Record<string, unknown>).errors)
    );
  }
}
