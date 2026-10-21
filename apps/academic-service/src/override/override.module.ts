import { Module, forwardRef } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { ClockModule } from '../clock/clock.module';
import { BellScheduleModule } from '../bell-schedule/bell-schedule.module';
import { LectureModule } from '../lecture/lecture.module';
import { OverrideService } from './override.service';
import { OverrideAdminController } from './override-admin.controller';
import {
  ATTENDANCE_SESSION_CHECKER,
  DefaultAttendanceSessionChecker,
} from '../lecture/interfaces/attendance-session-checker.interface';

@Module({
  imports: [
    PrismaModule,
    AuditModule,
    ClockModule,
    BellScheduleModule,
    forwardRef(() => LectureModule),
  ],
  controllers: [OverrideAdminController],
  providers: [
    OverrideService,
    {
      provide: ATTENDANCE_SESSION_CHECKER,
      useClass: DefaultAttendanceSessionChecker,
    },
  ],
  exports: [OverrideService],
})
export class OverrideModule {}
