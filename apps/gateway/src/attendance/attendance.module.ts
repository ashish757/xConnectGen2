import { Module } from '@nestjs/common';
import { TeacherLectureController } from './teacher-lecture.controller';
import { TeacherAttendanceController } from './teacher-attendance.controller';
import { TeacherLectureGatewayService } from './teacher-lecture.service';

import { StudentAttendanceController } from './student-attendance.controller';
import { StudentAttendanceGatewayService } from './student-attendance.service';
import { TeacherReportController } from './teacher-report.controller';
import { TeacherReportGatewayService } from './teacher-report.service';

@Module({
  controllers: [
    TeacherLectureController,
    TeacherAttendanceController,
    StudentAttendanceController,
    TeacherReportController,
  ],
  providers: [
    TeacherLectureGatewayService,
    StudentAttendanceGatewayService,
    TeacherReportGatewayService,
  ],
  exports: [
    TeacherLectureGatewayService,
    StudentAttendanceGatewayService,
    TeacherReportGatewayService,
  ],
})
export class AttendanceGatewayModule {}
