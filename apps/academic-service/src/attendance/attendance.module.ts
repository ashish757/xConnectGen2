import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { ClockModule } from '../clock/clock.module';
import { AttendancePolicyService } from './attendance-policy.service';
import { AttendanceAdminController } from './attendance-admin.controller';
import { TeacherLectureService } from './teacher-lecture.service';
import { TeacherLectureController } from './teacher-lecture.controller';
import { AttendanceMarkingService } from './attendance-marking.service';
import {
  ATTENDANCE_CHANGED_NOTIFIER,
  NoopAttendanceChangedNotifier,
} from './interfaces/attendance-changed-notifier.interface';

@Module({
  imports: [PrismaModule, AuditModule, ClockModule],
  controllers: [AttendanceAdminController, TeacherLectureController],
  providers: [
    AttendancePolicyService,
    TeacherLectureService,
    AttendanceMarkingService,
    {
      provide: ATTENDANCE_CHANGED_NOTIFIER,
      useClass: NoopAttendanceChangedNotifier,
    },
  ],
  exports: [
    AttendancePolicyService,
    TeacherLectureService,
    AttendanceMarkingService,
    ATTENDANCE_CHANGED_NOTIFIER,
  ],
})
export class AttendanceModule {}
