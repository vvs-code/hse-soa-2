import { Injectable, NestInterceptor, ExecutionContext, CallHandler, Logger } from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { randomUUID } from 'crypto';
import { Request, Response } from 'express';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();
    const response = context.switchToHttp().getResponse<Response>();

    const requestId = (request.headers['x-request-id'] as string) ?? randomUUID();
    response.setHeader('X-Request-Id', requestId);

    const startTime = Date.now();

    return next.handle().pipe(
      tap({
        next: () => this.log(request, response, requestId, startTime),
        error: () => this.log(request, response, requestId, startTime),
      }),
    );
  }

  private log(request: Request, response: Response, requestId: string, startTime: number) {
    const durationMs = Date.now() - startTime;
    const user = request.user as { sub?: number } | undefined;

    const entry: Record<string, unknown> = {
      request_id: requestId,
      method: request.method,
      endpoint: request.originalUrl,
      status_code: response.statusCode,
      duration_ms: durationMs,
      user_id: user?.sub ?? null,
      timestamp: new Date().toISOString(),
    };

    if (['POST', 'PUT', 'DELETE'].includes(request.method) && request.body) {
      entry.request_body = this.maskSensitiveFields(request.body);
    }

    this.logger.log(JSON.stringify(entry));
  }

  private maskSensitiveFields(body: Record<string, unknown>): Record<string, unknown> {
    const masked = { ...body };
    for (const key of Object.keys(masked)) {
      if (key.toLowerCase().includes('password') || key.toLowerCase().includes('secret')) {
        masked[key] = '***';
      }
    }
    return masked;
  }
}
