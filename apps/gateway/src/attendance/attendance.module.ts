import { Module } from '@nestjs/common';
import { TeacherLectureController } from './teacher-lecture.controller';
import { TeacherAttendanceController } from './teacher-attendance.controller';
import { TeacherLectureGatewayService } from './teacher-lecture.service';

@Module({
  controllers: [TeacherLectureController, TeacherAttendanceController],
  providers: [TeacherLectureGatewayService],
  exports: [TeacherLectureGatewayService],
})
export class AttendanceGatewayModule {}
