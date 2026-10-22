import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { HealthController } from './health.controller';
import { PrismaModule } from './prisma/prisma.module';
import { CredentialModule } from './credential/credential.module';
import { TokenModule } from './token/token.module';
import { SessionModule } from './session/session.module';
import { MailModule } from './mail/mail.module';
import { ForgotPasswordModule } from './forgot-password/forgot-password.module';
import { SecurityEventModule } from './security-event/security-event.module';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    PrismaModule,
    TokenModule,
    CredentialModule,
    SessionModule,
    MailModule,
    ForgotPasswordModule,
    SecurityEventModule,
  ],
  controllers: [HealthController],
  providers: [],
})
export class AppModule {}
