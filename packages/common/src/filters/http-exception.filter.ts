import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { ErrorCode } from '@xconnect/contracts';
import { Response } from 'express';

@Catch()
export class GlobalHttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalHttpExceptionFilter.name);

  catch(exception: any, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code: string = ErrorCode.INTERNAL;
    let message: string = 'Internal server error';

    // 1. Check for RxJS TimeoutError
    if (exception?.name === 'TimeoutError' || exception?.message?.includes('Timeout')) {
      status = HttpStatus.SERVICE_UNAVAILABLE;
      code = 'SERVICE_UNAVAILABLE';
      message = 'Service unavailable';
    }
    // 2. Check for TCP microservice connection failures
    else if (
      exception?.code === 'ECONNREFUSED' ||
      exception?.message?.includes('ECONNREFUSED') ||
      exception?.message?.includes('connection refused') ||
      exception?.message?.includes('Connection closed')
    ) {
      status = HttpStatus.SERVICE_UNAVAILABLE;
      code = 'SERVICE_UNAVAILABLE';
      message = 'Service unavailable';
    }
    // 3. Check for RPC error payload directly or inside error property
    else {
      const rpcError =
        exception?.error ||
        (exception?.code && Object.values(ErrorCode).includes(exception.code) ? exception : null);

      if (rpcError && typeof rpcError === 'object' && 'code' in rpcError) {
        const rpcCode = rpcError.code as ErrorCode;
        switch (rpcCode) {
          case ErrorCode.AUTHENTICATION_FAILED:
            status = HttpStatus.UNAUTHORIZED;
            code = ErrorCode.AUTHENTICATION_FAILED;
            message = 'Authentication failed';
            break;
          case ErrorCode.INVALID_OR_EXPIRED_CODE:
            status = HttpStatus.BAD_REQUEST;
            code = ErrorCode.INVALID_OR_EXPIRED_CODE;
            message = 'Invalid or expired code';
            break;
          case ErrorCode.VALIDATION_FAILED:
            status = HttpStatus.BAD_REQUEST;
            code = ErrorCode.VALIDATION_FAILED;
            message = rpcError.message || 'Validation failed';
            break;
          case ErrorCode.FORBIDDEN:
            status = HttpStatus.FORBIDDEN;
            code = ErrorCode.FORBIDDEN;
            message = rpcError.message || 'Forbidden';
            break;
          case ErrorCode.NOT_FOUND:
            status = HttpStatus.NOT_FOUND;
            code = ErrorCode.NOT_FOUND;
            message = rpcError.message || 'Resource not found';
            break;
          case ErrorCode.CONFLICT:
            status = HttpStatus.CONFLICT;
            code = ErrorCode.CONFLICT;
            message = rpcError.message || 'Conflict';
            break;
          case ErrorCode.PROVISIONING_FAILED:
            status = HttpStatus.BAD_GATEWAY;
            code = ErrorCode.PROVISIONING_FAILED;
            message = rpcError.message || 'Provisioning failed';
            break;
          case ErrorCode.FUTURE_DATE:
          case ErrorCode.TOO_OLD:
          case ErrorCode.ROSTER_MISMATCH:
          case ErrorCode.QUIZ_LECTURE_MISMATCH:
          case ErrorCode.QUIZ_NOT_LIVE:
          case ErrorCode.QUIZ_TIME_EXPIRED:
          case ErrorCode.QUIZ_NOT_EDITABLE:
          case ErrorCode.QUIZ_NOT_CLOSED:
          case ErrorCode.QUIZ_CANNOT_CANCEL:
          case ErrorCode.QUIZ_CANNOT_DELETE:
          case ErrorCode.QUIZ_INVALID_QUESTION_COUNT:
          case ErrorCode.QUIZ_INVALID_OPTIONS:
            status = HttpStatus.BAD_REQUEST;
            code = rpcCode;
            message = rpcError.message || 'Validation failed';
            break;
          case ErrorCode.LECTURE_NOT_FOUND:
          case ErrorCode.QUIZ_NOT_FOUND:
          case ErrorCode.QUIZ_OPTION_NOT_FOUND:
          case ErrorCode.QUIZ_ATTEMPT_NOT_FOUND:
            status = HttpStatus.NOT_FOUND;
            code = rpcCode;
            message = rpcError.message || 'Resource not found';
            break;
          case ErrorCode.LECTURE_CANCELLED:
          case ErrorCode.ATTENDANCE_LOCKED:
          case ErrorCode.VERSION_MISMATCH:
          case ErrorCode.ALREADY_MARKED:
          case ErrorCode.CANNOT_CHANGE_PUBLISHED_QUIZ_LECTURE:
          case ErrorCode.QUIZ_ALREADY_SUBMITTED:
          case ErrorCode.QUIZ_ALREADY_PUBLISHED:
            status = HttpStatus.CONFLICT;
            code = rpcCode;
            message = rpcError.message || 'Conflict';
            break;
          case ErrorCode.NOT_ASSIGNED_TEACHER:
          case ErrorCode.ATTENDANCE_BLOCKED:
            status = HttpStatus.FORBIDDEN;
            code = rpcCode;
            message = rpcError.message || 'Forbidden';
            break;
          case ErrorCode.INTERNAL:
          default:
            status = HttpStatus.INTERNAL_SERVER_ERROR;
            code = ErrorCode.INTERNAL;
            message = 'Internal server error';
            break;
        }
      }
      // 4. Check for Nest HttpException
      else if (exception instanceof HttpException) {
        status = exception.getStatus();
        const res = exception.getResponse();

        if (typeof res === 'object' && res !== null) {
          const resObj = res as Record<string, any>;
          if (resObj.code && resObj.message) {
            code = resObj.code;
            message = Array.isArray(resObj.message) ? resObj.message[0] : resObj.message;
          } else if (status === HttpStatus.BAD_REQUEST) {
            code = ErrorCode.VALIDATION_FAILED;
            message = Array.isArray(resObj.message)
              ? resObj.message[0]
              : resObj.message || 'Validation failed';
          } else if (status === HttpStatus.UNAUTHORIZED) {
            code = ErrorCode.AUTHENTICATION_FAILED;
            message = 'Authentication failed';
          } else if (status === HttpStatus.FORBIDDEN) {
            code = ErrorCode.FORBIDDEN;
            message = resObj.message || 'Forbidden';
          } else if (status === HttpStatus.NOT_FOUND) {
            code = ErrorCode.NOT_FOUND;
            message = resObj.message || 'Resource not found';
          } else if (status === HttpStatus.TOO_MANY_REQUESTS) {
            code = 'TOO_MANY_REQUESTS';
            message = 'Too many requests';
          } else {
            code = resObj.code || (status >= 500 ? ErrorCode.INTERNAL : 'ERROR');
            message = status >= 500 ? 'Internal server error' : resObj.message || exception.message;
          }
        } else {
          if (status === HttpStatus.UNAUTHORIZED) {
            code = ErrorCode.AUTHENTICATION_FAILED;
            message = 'Authentication failed';
          } else if (status === HttpStatus.TOO_MANY_REQUESTS) {
            code = 'TOO_MANY_REQUESTS';
            message = 'Too many requests';
          } else {
            message = typeof res === 'string' ? res : exception.message;
          }
        }
      }
      // 5. Check for standard HTTP errors with status / statusCode (e.g. from body-parser)
      else if (typeof (exception?.status || exception?.statusCode) === 'number') {
        status = exception.status || exception.statusCode;
        if (status === HttpStatus.PAYLOAD_TOO_LARGE || exception?.type === 'entity.too.large') {
          code = 'PAYLOAD_TOO_LARGE';
          message = 'Payload too large';
        } else {
          code = status >= 500 ? ErrorCode.INTERNAL : 'ERROR';
          message = exception.message || 'Error';
        }
      }
      // 6. Any other unexpected error
      else {
        status = HttpStatus.INTERNAL_SERVER_ERROR;
        code = ErrorCode.INTERNAL;
        message = 'Internal server error';
      }
    }

    // Never log bodies, passwords, tokens, cookies or Authorization headers
    if (status >= 500) this.logger.error('DEBUG EXCEPTION:', exception);
    this.logger.error(`${request?.method} ${request?.url} -> ${status} [${code}]`);

    response.status(status).json({
      code,
      message,
    });
  }
}
