import { Global, Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { SecurityEventService } from './security-event.service';
import { SecurityEventController } from './security-event.controller';

@Global()
@Module({
  imports: [PrismaModule],
  controllers: [SecurityEventController],
  providers: [SecurityEventService],
  exports: [SecurityEventService],
})
export class SecurityEventModule {}
