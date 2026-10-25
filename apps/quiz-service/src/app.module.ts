import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { HealthController } from './health.controller';
import { PrismaModule } from './prisma/prisma.module';
import { QuizModule } from './quiz/quiz.module';
import { BankModule } from './bank/bank.module';
import { AllowedRolesGuard } from './common/guards/allowed-roles.guard';

@Module({
  imports: [PrismaModule, QuizModule, BankModule],
  controllers: [HealthController],
  providers: [
    {
      provide: APP_GUARD,
      useClass: AllowedRolesGuard,
    },
  ],
})
export class AppModule {}
