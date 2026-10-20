export function Cron(...args: any[]): MethodDecorator {
  return () => {};
}

export function Interval(...args: any[]): MethodDecorator {
  return () => {};
}

export function Timeout(...args: any[]): MethodDecorator {
  return () => {};
}

export const CronExpression = {
  EVERY_HOUR: '0 0 * * * *',
  EVERY_DAY_AT_MIDNIGHT: '0 0 0 * * *',
};

export class ScheduleModule {
  static forRoot() {
    return {
      module: ScheduleModule,
    };
  }
}
