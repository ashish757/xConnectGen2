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

export function forwardRef<T = any>(fn: () => T): any {
  try {
    return fn();
  } catch {
    return undefined;
  }
}

export function Controller(): ClassDecorator {
  return () => {};
}

export function UsePipes(): MethodDecorator & ClassDecorator {
  return () => {};
}

export function UseFilters(): MethodDecorator & ClassDecorator {
  return () => {};
}

export function Catch(): ClassDecorator {
  return () => {};
}

export class Logger {
  constructor(private readonly context?: string) {}
  log(...args: any[]) {}
  error(...args: any[]) {}
  warn(...args: any[]) {}
  debug(...args: any[]) {}
  static log(...args: any[]) {}
  static error(...args: any[]) {}
  static warn(...args: any[]) {}
}

export class BadRequestException extends Error {
  constructor(public readonly response: any) {
    super(typeof response === 'string' ? response : response.message);
  }
}

export interface ArgumentsHost {
  switchToRpc(): any;
  switchToHttp(): any;
  switchToWs(): any;
  getType(): string;
}

export interface ExecutionContext extends ArgumentsHost {
  getHandler(): any;
  getClass(): any;
}

export interface CanActivate {
  canActivate(context: any): boolean | Promise<boolean>;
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
