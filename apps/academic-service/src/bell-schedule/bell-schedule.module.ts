import { Module } from '@nestjs/common';
import { BellScheduleService } from './bell-schedule.service';
import { BellScheduleAdminController } from './bell-schedule-admin.controller';

@Module({
  controllers: [BellScheduleAdminController],
  providers: [BellScheduleService],
  exports: [BellScheduleService],
})
export class BellScheduleModule {}
