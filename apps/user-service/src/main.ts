/// <reference types="node" />
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { AppModule } from './app.module';

async function bootstrap() {
  const host = process.env.HOST || '127.0.0.1';
  const port = process.env.PORT ? parseInt(process.env.PORT, 10) : 4002;

  const app = await NestFactory.createMicroservice<MicroserviceOptions>(
    AppModule,
    {
      transport: Transport.TCP,
      options: {
        host,
        port,
      },
    },
  );

  app.enableShutdownHooks();

  await app.listen();
  Logger.log(`User microservice is listening on ${host}:${port}`, 'Bootstrap');
}
bootstrap();
