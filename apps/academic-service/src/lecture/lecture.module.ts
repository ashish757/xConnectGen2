import { Module, forwardRef } from '@nestjs/common';
import { LectureService } from './lecture.service';
import { LectureGenerationService } from './lecture-generation.service';
import { LectureAdminController } from './lecture-admin.controller';
import { LectureQuizController } from './lecture-quiz.controller';
import { TimetableModule } from '../timetable/timetable.module';
import {
  ATTENDANCE_SESSION_CHECKER,
  PrismaAttendanceSessionChecker,
} from './interfaces/attendance-session-checker.interface';
import {
  CALENDAR_DAY_CHECKER,
  DefaultCalendarDayChecker,
} from './interfaces/calendar-day-checker.interface';

import { CalendarDayModule } from '../calendar-day/calendar-day.module';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule, forwardRef(() => TimetableModule), CalendarDayModule],
  controllers: [LectureAdminController, LectureQuizController],
  providers: [
    LectureService,
    LectureGenerationService,
    PrismaAttendanceSessionChecker,
    {
      provide: ATTENDANCE_SESSION_CHECKER,
      useExisting: PrismaAttendanceSessionChecker,
    },
  ],
  exports: [LectureService, LectureGenerationService],
})
export class LectureModule {}
