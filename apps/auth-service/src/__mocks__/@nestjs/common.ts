export function Injectable(): ClassDecorator {
  return () => {};
}

export function Inject(token?: any): ParameterDecorator & PropertyDecorator {
  return () => {};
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

export interface RpcExceptionFilter<T = any> {
  catch(exception: T, host: ArgumentsHost): any;
}
