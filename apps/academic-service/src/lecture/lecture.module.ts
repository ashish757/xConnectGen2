import { Module, forwardRef } from '@nestjs/common';
import { LectureService } from './lecture.service';
import { LectureGenerationService } from './lecture-generation.service';
import { LectureAdminController } from './lecture-admin.controller';
import { TimetableModule } from '../timetable/timetable.module';
import {
  ATTENDANCE_SESSION_CHECKER,
  DefaultAttendanceSessionChecker,
} from './interfaces/attendance-session-checker.interface';
import {
  CALENDAR_DAY_CHECKER,
  DefaultCalendarDayChecker,
} from './interfaces/calendar-day-checker.interface';

@Module({
  imports: [forwardRef(() => TimetableModule)],
  controllers: [LectureAdminController],
  providers: [
    LectureService,
    LectureGenerationService,
    DefaultAttendanceSessionChecker,
    DefaultCalendarDayChecker,
    {
      provide: ATTENDANCE_SESSION_CHECKER,
      useExisting: DefaultAttendanceSessionChecker,
    },
    {
      provide: CALENDAR_DAY_CHECKER,
      useExisting: DefaultCalendarDayChecker,
    },
  ],
  exports: [LectureService, LectureGenerationService],
})
export class LectureModule {}
