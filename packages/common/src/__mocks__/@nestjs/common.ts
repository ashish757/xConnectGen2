import 'reflect-metadata';

export function Injectable(): ClassDecorator {
  return () => {};
}

export function Inject(token?: any): ParameterDecorator {
  return () => {};
}

export function Optional(): ParameterDecorator {
  return () => {};
}

export function Catch(...exceptions: any[]): ClassDecorator {
  return () => {};
}

export const HttpStatus = {
  OK: 200,
  CREATED: 201,
  ACCEPTED: 202,
  NO_CONTENT: 204,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  TOO_MANY_REQUESTS: 429,
  INTERNAL_SERVER_ERROR: 500,
  BAD_GATEWAY: 502,
  SERVICE_UNAVAILABLE: 503,
} as const;

export class Logger {
  constructor(public context?: string) {}
  log(msg: any) {}
  error(msg: any) {}
  warn(msg: any) {}
  debug(msg: any) {}
}

export class HttpException extends Error {
  constructor(
    public readonly response: any,
    public readonly status: number,
  ) {
    super(typeof response === 'string' ? response : response?.message || 'Http Exception');
  }

  getStatus(): number {
    return this.status;
  }

  getResponse(): any {
    return this.response;
  }
}

export class BadRequestException extends HttpException {
  constructor(response: any = 'Bad Request') {
    super(response, 400);
  }
}

export class UnauthorizedException extends HttpException {
  constructor(response: any = 'Unauthorized') {
    super(response, 401);
  }
}

export class ForbiddenException extends HttpException {
  constructor(response: any = 'Forbidden') {
    super(response, 403);
  }
}

export class NotFoundException extends HttpException {
  constructor(response: any = 'Not Found') {
    super(response, 404);
  }
}

export function SetMetadata<K = any, V = any>(metadataKey: K, metadataValue: V): any {
  return (target: any, key?: string | symbol, descriptor?: any) => {
    if (descriptor) {
      Reflect.defineMetadata(metadataKey, metadataValue, descriptor.value);
      return descriptor;
    }
    Reflect.defineMetadata(metadataKey, metadataValue, target);
    return target;
  };
}

export function createParamDecorator(factory: (data: any, ctx: any) => any) {
  return (data?: any) => (target: any, key: any, index: any) => {};
}

export interface CanActivate {
  canActivate(context: any): boolean | Promise<boolean>;
}

export interface ExecutionContext {
  switchToHttp(): any;
  getHandler(): any;
  getClass(): any;
}

export interface ArgumentsHost {
  switchToHttp(): any;
  getArgs(): any[];
  getArgByIndex(index: number): any;
  switchToRpc(): any;
  switchToWs(): any;
}

export interface ExceptionFilter<T = any> {
  catch(exception: T, host: ArgumentsHost): any;
}
