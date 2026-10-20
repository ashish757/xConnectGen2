import 'reflect-metadata';

export class Reflector {
  get<T = any>(metadataKey: any, target: any): T {
    return Reflect.getMetadata(metadataKey, target);
  }

  getAllAndOverride<T = any>(metadataKey: any, targets: (Function | object)[]): T {
    for (const target of targets) {
      if (!target) continue;
      const result = Reflect.getMetadata(metadataKey, target);
      if (result !== undefined) {
        return result;
      }
    }
    return undefined as unknown as T;
  }
}
