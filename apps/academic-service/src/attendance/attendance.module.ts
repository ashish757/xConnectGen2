import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { ClockModule } from '../clock/clock.module';
import { AttendancePolicyService } from './attendance-policy.service';
import { AttendanceAdminController } from './attendance-admin.controller';
import { TeacherLectureService } from './teacher-lecture.service';
import { TeacherLectureController } from './teacher-lecture.controller';
import { AttendanceMarkingService } from './attendance-marking.service';
import { StudentAttendanceService } from './student-attendance.service';
import { StudentAttendanceController } from './student-attendance.controller';
import { AttendanceReportService } from './attendance-report.service';
import { AttendanceReportController } from './attendance-report.controller';
import {
  ATTENDANCE_CHANGED_NOTIFIER,
  NoopAttendanceChangedNotifier,
  TcpAttendanceChangedNotifier,
} from './interfaces/attendance-changed-notifier.interface';

import { AttendanceInternalController } from './attendance-internal.controller';

@Module({
  imports: [PrismaModule, AuditModule, ClockModule],
  controllers: [
    AttendanceAdminController,
    TeacherLectureController,
    StudentAttendanceController,
    AttendanceReportController,
    AttendanceInternalController,
  ],
  providers: [
    AttendancePolicyService,
    TeacherLectureService,
    AttendanceMarkingService,
    StudentAttendanceService,
    AttendanceReportService,
    {
      provide: ATTENDANCE_CHANGED_NOTIFIER,
      useClass: TcpAttendanceChangedNotifier,
    },
  ],
  exports: [
    AttendancePolicyService,
    TeacherLectureService,
    AttendanceMarkingService,
    StudentAttendanceService,
    AttendanceReportService,
    ATTENDANCE_CHANGED_NOTIFIER,
  ],
})
export class AttendanceModule {}
