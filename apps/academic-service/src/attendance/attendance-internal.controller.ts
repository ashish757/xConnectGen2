import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  ACADEMIC_ATTENDANCE_PATTERNS,
  LectureAttendanceStatusesResponse,
  Role,
  StudentLectureAttendanceStatusResponse,
} from '@xconnect/contracts';
import { AllowedRoles } from '../common/decorators';
import { TeacherLectureService } from './teacher-lecture.service';
import {
  LectureAttendanceStatusesDto,
  StudentLectureAttendanceStatusDto,
} from './dto/attendance-internal.dto';

@Controller()
export class AttendanceInternalController {
  constructor(
    private readonly teacherLectureService: TeacherLectureService,
  ) {}

  @AllowedRoles(Role.TEACHER, Role.STUDENT, Role.SUPER_ADMIN)
  @MessagePattern(ACADEMIC_ATTENDANCE_PATTERNS.STATUS_FOR_STUDENT)
  async getStatusForStudent(
    @Payload() payload: StudentLectureAttendanceStatusDto,
  ): Promise<StudentLectureAttendanceStatusResponse> {
    return this.teacherLectureService.getStatusForStudent(
      payload.lectureId,
      payload.studentId,
    );
  }

  @AllowedRoles(Role.TEACHER, Role.STUDENT, Role.SUPER_ADMIN)
  @MessagePattern(ACADEMIC_ATTENDANCE_PATTERNS.STATUSES_FOR_LECTURE)
  async getStatusesForLecture(
    @Payload() payload: LectureAttendanceStatusesDto,
  ): Promise<LectureAttendanceStatusesResponse> {
    return this.teacherLectureService.getStatusesForLecture(
      payload.lectureId,
    );
  }
}
