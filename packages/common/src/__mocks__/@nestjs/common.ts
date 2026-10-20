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
