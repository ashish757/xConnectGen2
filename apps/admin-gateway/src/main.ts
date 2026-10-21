/// <reference types="node" />
import 'dotenv/config';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { Request, Response, NextFunction, json, urlencoded } from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  });

  // Trust proxy configuration (default off)
  const trustProxy = process.env.TRUST_PROXY;
  if (trustProxy && trustProxy.toLowerCase() !== 'false' && trustProxy !== '0') {
    app.set('trust proxy', trustProxy === 'true' ? 1 : trustProxy);
  }

  // Security middlewares
  app.use(helmet());
  app.use(cookieParser());
  app.use((req: Request, res: Response, next: NextFunction) => {
    const isReplaceAll = Boolean(req.url && req.url.includes('/slots/replace-all'));
    const limit = isReplaceAll ? '1mb' : '100kb';
    json({ limit })(req, res, next);
  });
  app.use(urlencoded({ extended: true, limit: '100kb' }));

  // CORS configuration
  const corsOriginsEnv =
    process.env.ADMIN_CORS_ORIGINS || 'http://localhost:5174';
  const corsOrigins = corsOriginsEnv
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.enableCors({
    origin: corsOrigins,
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.enableShutdownHooks();

  const port = process.env.PORT ? parseInt(process.env.PORT, 10) : 3100;
  await app.listen(port, '0.0.0.0');
  Logger.log(`Admin Gateway is listening on 0.0.0.0:${port}`, 'Bootstrap');
}
bootstrap();
