export class RpcException extends Error {
  constructor(private readonly error: any) {
    super(typeof error === 'string' ? error : error?.message || 'RpcException');
    this.name = 'RpcException';
  }

  getError(): any {
    return this.error;
  }
}

export function MessagePattern(pattern?: any): MethodDecorator {
  return () => {};
}

export function EventPattern(pattern?: any): MethodDecorator {
  return () => {};
}

export function Payload(): ParameterDecorator {
  return () => {};
}

export function Ctx(): ParameterDecorator {
  return () => {};
}

export enum Transport {
  TCP = 0,
  REDIS = 1,
}
