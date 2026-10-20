import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { CSRF_GUARD_OPTIONS, CsrfGuard } from '@xconnect/common';
import { SERVICES } from '@xconnect/contracts';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

@Module({
  imports: [
    ClientsModule.register([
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
    ]),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    CsrfGuard,
    {
      provide: CSRF_GUARD_OPTIONS,
      useFactory: () => ({
        allowedOrigins: (process.env.ADMIN_CORS_ORIGINS || 'http://localhost:5174')
          .split(',')
          .map((o) => o.trim())
          .filter(Boolean),
        requiredHeaderValue: 'xconnect-admin',
      }),
    },
  ],
  exports: [AuthService],
})
export class AuthModule {}
