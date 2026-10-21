/// <reference types="node" />
import {
  MiddlewareConsumer,
  Module,
  NestModule,
} from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import {
  AUTH_GUARD_OPTIONS,
  AuthGuard,
  GlobalHttpExceptionFilter,
  ROLES_GUARD_OPTIONS,
  RolesGuard,
  ScopeGuard,
} from '@xconnect/common';
import { Role, SERVICES, TOKEN_AUDIENCE } from '@xconnect/contracts';
import { AdminModule } from './admin/admin.module';
import { AuthModule } from './auth/auth.module';
import { IpAllowlistMiddleware } from './common/ip-allowlist.middleware';
import { NoCacheMiddleware } from './common/no-cache.middleware';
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
        {
          name: SERVICES.ACADEMIC,
          transport: Transport.TCP,
          options: {
            host: process.env.ACADEMIC_HOST || '127.0.0.1',
            port: process.env.ACADEMIC_PORT
              ? parseInt(process.env.ACADEMIC_PORT, 10)
              : 4004,
          },
        },
      ],
    }),
    HealthModule,
    AuthModule,
    AdminModule,
  ],
  providers: [
    {
      provide: AUTH_GUARD_OPTIONS,
      useValue: {
        audience: TOKEN_AUDIENCE.ADMIN,
      },
    },
    {
      provide: ROLES_GUARD_OPTIONS,
      useValue: {
        defaultRoles: [Role.SUPER_ADMIN],
      },
    },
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
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(IpAllowlistMiddleware, NoCacheMiddleware).forRoutes('*');
  }
}
