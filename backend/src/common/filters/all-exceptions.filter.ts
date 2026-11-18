import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Request, Response } from 'express';
import { Prisma } from '@prisma/client';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = 'Something went wrong on our side. Please try again.';
    let fieldErrors: Record<string, string[]> | undefined;
    let code: string | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') message = body;
      else {
        const b = body as Record<string, any>;
        message = b.message ?? exception.message;
        fieldErrors = b.fieldErrors;
        code = b.code;
      }
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError && exception.code === 'P2002') {
      status = HttpStatus.CONFLICT;
      message = 'That value is already in use.';
    } else {
      const err = exception as Error;
      this.logger.error({ requestId: (req as any).requestId, path: req.originalUrl.split('?')[0], error: err?.message }, err?.stack);
    }

    res.status(status).json({
      statusCode: status,
      message,
      ...(code ? { code } : {}),
      ...(fieldErrors ? { fieldErrors } : {}),
      requestId: (req as any).requestId,
      path: req.originalUrl.split('?')[0],
      timestamp: new Date().toISOString(),
    });
  }
}
