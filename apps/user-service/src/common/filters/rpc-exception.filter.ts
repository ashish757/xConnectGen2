import {
  ArgumentsHost,
  Catch,
  Logger,
  RpcExceptionFilter,
} from '@nestjs/common';
import { Observable, throwError } from 'rxjs';
import { RpcException } from '@nestjs/microservices';
import { ErrorCode, RpcErrorPayload } from '@xconnect/contracts';
import { Prisma } from '../../generated/prisma/client';

@Catch()
export class RpcGlobalExceptionFilter implements RpcExceptionFilter<any> {
  private readonly logger = new Logger(RpcGlobalExceptionFilter.name);

  catch(exception: any, host: ArgumentsHost): Observable<any> {
    let payload: RpcErrorPayload;

    if (exception instanceof RpcException) {
      const error = exception.getError();
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        'message' in error
      ) {
        payload = error as RpcErrorPayload;
      } else {
        payload = {
          code: ErrorCode.INTERNAL,
          message: typeof error === 'string' ? error : 'Internal server error',
        };
      }
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        const target = Array.isArray(exception.meta?.target)
          ? exception.meta.target.join(', ')
          : (exception.meta?.target as string) || 'field';
        payload = {
          code: ErrorCode.CONFLICT,
          message: `A record with this ${target} already exists`,
        };
      } else if (exception.code === 'P2025') {
        payload = {
          code: ErrorCode.NOT_FOUND,
          message: 'Record not found',
        };
      } else if (exception.code === 'P2003') {
        payload = {
          code: ErrorCode.VALIDATION_FAILED,
          message: 'Referenced entity not found or foreign key constraint failed',
        };
      } else {
        this.logger.error(`Database error [${exception.code}]`);
        payload = {
          code: ErrorCode.INTERNAL,
          message: 'A database error occurred',
        };
      }
    } else if (exception instanceof Prisma.PrismaClientValidationError) {
      payload = {
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Invalid data provided for database operation',
      };
    } else if (exception?.name === 'BadRequestException' && exception?.response) {
      const resp = exception.response;
      const msg = Array.isArray(resp.message)
        ? resp.message[0]
        : resp.message || 'Validation failed';
      payload = {
        code: ErrorCode.VALIDATION_FAILED,
        message: msg,
        details: resp.message,
      };
    } else {
      this.logger.error(`Unhandled error: ${exception?.message || exception}`);
      payload = {
        code: ErrorCode.INTERNAL,
        message: 'An internal error occurred',
      };
    }

    return throwError(() => payload);
  }
}
