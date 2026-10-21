import { Module, forwardRef } from '@nestjs/common';
import { TimetableService } from './timetable.service';
import { TimetableConflictService } from './timetable-conflict.service';
import { TimetableAdminController } from './timetable-admin.controller';
import { LectureModule } from '../lecture/lecture.module';

@Module({
  imports: [forwardRef(() => LectureModule)],
  controllers: [TimetableAdminController],
  providers: [TimetableService, TimetableConflictService],
  exports: [TimetableService, TimetableConflictService],
})
export class TimetableModule {}
