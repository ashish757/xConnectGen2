import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { CalendarDayService } from './calendar-day.service';
import { CalendarDayAdminController } from './calendar-day-admin.controller';
import { CALENDAR_DAY_CHECKER } from '../lecture/interfaces/calendar-day-checker.interface';
import {
  ATTENDANCE_SESSION_CHECKER,
  DefaultAttendanceSessionChecker,
} from '../lecture/interfaces/attendance-session-checker.interface';

@Module({
  imports: [PrismaModule, AuditModule],
  controllers: [CalendarDayAdminController],
  providers: [
    CalendarDayService,
    {
      provide: CALENDAR_DAY_CHECKER,
      useExisting: CalendarDayService,
    },
    {
      provide: ATTENDANCE_SESSION_CHECKER,
      useClass: DefaultAttendanceSessionChecker,
    },
  ],
  exports: [CalendarDayService, CALENDAR_DAY_CHECKER],
})
export class CalendarDayModule {}
