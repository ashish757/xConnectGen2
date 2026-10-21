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

import { CalendarDayModule } from '../calendar-day/calendar-day.module';

@Module({
  imports: [forwardRef(() => TimetableModule), CalendarDayModule],
  controllers: [LectureAdminController],
  providers: [
    LectureService,
    LectureGenerationService,
    DefaultAttendanceSessionChecker,
    {
      provide: ATTENDANCE_SESSION_CHECKER,
      useExisting: DefaultAttendanceSessionChecker,
    },
  ],
  exports: [LectureService, LectureGenerationService],
})
export class LectureModule {}
