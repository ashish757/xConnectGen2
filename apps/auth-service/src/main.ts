/// <reference types="node" />
import 'dotenv/config';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { AppModule } from './app.module';
import { RpcGlobalExceptionFilter } from './common/filters/rpc-exception.filter';

async function bootstrap() {
  if (process.env.NODE_ENV === 'production' && !process.env.OTP_HMAC_SECRET) {
    throw new Error('OTP_HMAC_SECRET must be defined in production');
  }

  const host = process.env.HOST || '127.0.0.1';
  const port = process.env.PORT ? parseInt(process.env.PORT, 10) : 4001;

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

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  app.useGlobalFilters(new RpcGlobalExceptionFilter());

  app.enableShutdownHooks();

  await app.listen();
  Logger.log(`Auth microservice is listening on ${host}:${port}`, 'Bootstrap');
}
bootstrap();
