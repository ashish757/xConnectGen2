import { Module } from '@nestjs/common';
import { TimetableService } from './timetable.service';
import { TimetableConflictService } from './timetable-conflict.service';
import { TimetableAdminController } from './timetable-admin.controller';

@Module({
  controllers: [TimetableAdminController],
  providers: [TimetableService, TimetableConflictService],
  exports: [TimetableService, TimetableConflictService],
})
export class TimetableModule {}
