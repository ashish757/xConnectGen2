/// <reference types="node" />
import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { SERVICES } from '@xconnect/contracts';
import { HealthModule } from './health/health.module';

@Module({
  imports: [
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
    HealthModule,
  ],
})
export class AppModule {}
