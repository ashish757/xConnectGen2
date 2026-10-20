import { of } from 'rxjs';

export enum Transport {
  TCP = 0,
  REDIS = 1,
  NATS = 2,
  MQTT = 3,
  GRPC = 4,
  RMQ = 5,
  KAFKA = 6,
}

export abstract class ClientProxy {
  abstract send<TResult = any, TInput = any>(pattern: any, data: TInput): any;
  abstract emit<TResult = any, TInput = any>(pattern: any, data: TInput): any;
}

export class ClientsModule {
  static register(options: { isGlobal?: boolean; clients: any[] } | any[]) {
    const clients = Array.isArray(options) ? options : options?.clients || [];
    const isGlobal = Array.isArray(options) ? false : options?.isGlobal;
    return {
      module: ClientsModule,
      global: isGlobal,
      providers: clients.map((c: any) => ({
        provide: c.name,
        useValue: {
          send: () => of({}),
          emit: () => of({}),
        },
      })),
      exports: clients.map((c: any) => c.name),
    };
  }
}

export class RpcException extends Error {
  constructor(private readonly error: any) {
    super(typeof error === 'string' ? error : error?.message || 'RpcException');
    this.name = 'RpcException';
  }

  getError(): any {
    return this.error;
  }
}
