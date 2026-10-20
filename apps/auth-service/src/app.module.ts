import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { PrismaModule } from './prisma/prisma.module';
import { CredentialModule } from './credential/credential.module';

@Module({
  imports: [PrismaModule, CredentialModule],
  controllers: [HealthController],
  providers: [],
})
export class AppModule {}
