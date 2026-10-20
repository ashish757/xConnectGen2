/// <reference types="node" />
import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuthGuard, RolesGuard, ScopeGuard } from '@xconnect/common';
import { SERVICES } from '@xconnect/contracts';
import { AuthModule } from './auth/auth.module';
import { GlobalHttpExceptionFilter } from './common/filters/http-exception.filter';
import { HealthModule } from './health/health.module';

const defaultThrottleLimit = process.env.THROTTLE_LIMIT
  ? parseInt(process.env.THROTTLE_LIMIT, 10)
  : 100;

@Module({
  imports: [
    ThrottlerModule.forRoot([
      {
        name: 'default',
        ttl: 60000,
        limit: defaultThrottleLimit,
      },
    ]),
    ClientsModule.register({
      isGlobal: true,
      clients: [
        {
          name: SERVICES.AUTH,
          transport: Transport.TCP,
          options: {
            host: process.env.AUTH_HOST || '127.0.0.1',
            port: process.env.AUTH_PORT
              ? parseInt(process.env.AUTH_PORT, 10)
              : 4001,
          },
        },
        {
          name: SERVICES.USER,
          transport: Transport.TCP,
          options: {
            host: process.env.USER_HOST || '127.0.0.1',
            port: process.env.USER_PORT
              ? parseInt(process.env.USER_PORT, 10)
              : 4002,
          },
        },
        {
          name: SERVICES.QUIZ,
          transport: Transport.TCP,
          options: {
            host: process.env.QUIZ_HOST || '127.0.0.1',
            port: process.env.QUIZ_PORT
              ? parseInt(process.env.QUIZ_PORT, 10)
              : 4003,
          },
        },
      ],
    }),
    AuthModule,
    HealthModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: AuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: ScopeGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    {
      provide: APP_FILTER,
      useClass: GlobalHttpExceptionFilter,
    },
  ],
})
export class AppModule {}
