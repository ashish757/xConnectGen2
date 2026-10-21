import { Controller } from '@nestjs/common';
import { MessagePattern, Payload, RpcException } from '@nestjs/microservices';
import {
  ACADEMIC_TEACHER_PATTERNS,
  ActorContext,
  AttendanceSessionResponse,
  ErrorCode,
  LectureRosterResponse,
  Role,
  TeacherLectureItem,
} from '@xconnect/contracts';
import { TeacherLectureService } from './teacher-lecture.service';
import { AttendanceMarkingService } from './attendance-marking.service';
import { TeacherLecturesRangeDto } from './dto/teacher-lectures-range.dto';
import { GetLectureRosterDto } from './dto/get-lecture-roster.dto';
import { MarkAttendanceDto } from './dto/mark-attendance.dto';
import { EditAttendanceDto } from './dto/edit-attendance.dto';
import { Actor, AllowedRoles } from '../common/decorators';

@AllowedRoles(Role.TEACHER)
@Controller()
export class TeacherLectureController {
  constructor(
    private readonly teacherLectureService: TeacherLectureService,
    private readonly attendanceMarkingService: AttendanceMarkingService,
  ) {}

  @MessagePattern(ACADEMIC_TEACHER_PATTERNS.LECTURES_TODAY)
  async getLecturesToday(
    @Actor() actor: ActorContext,
  ): Promise<TeacherLectureItem[]> {
    return this.teacherLectureService.getLecturesToday(actor);
  }

  @MessagePattern(ACADEMIC_TEACHER_PATTERNS.LECTURES_PENDING)
  async getLecturesPending(
    @Actor() actor: ActorContext,
  ): Promise<TeacherLectureItem[]> {
    return this.teacherLectureService.getLecturesPending(actor);
  }

  @MessagePattern(ACADEMIC_TEACHER_PATTERNS.LECTURES_RANGE)
  async getLecturesRange(
    @Payload() payload: TeacherLecturesRangeDto,
    @Actor() actor: ActorContext,
  ): Promise<TeacherLectureItem[]> {
    return this.teacherLectureService.getLecturesRange(actor, payload);
  }

  @MessagePattern(ACADEMIC_TEACHER_PATTERNS.LECTURE_ROSTER)
  async getLectureRoster(
    @Payload() payload: GetLectureRosterDto | { id?: string; lectureId?: string },
    @Actor() actor: ActorContext,
  ): Promise<LectureRosterResponse> {
    const lectureId = (payload as any)?.lectureId || (payload as any)?.id;
    if (!lectureId) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'lectureId is required',
      });
    }
    return this.teacherLectureService.getLectureRoster(actor, lectureId);
  }

  @MessagePattern(ACADEMIC_TEACHER_PATTERNS.MARK)
  async markAttendance(
    @Payload() payload: MarkAttendanceDto,
    @Actor() actor: ActorContext,
  ): Promise<AttendanceSessionResponse> {
    return this.attendanceMarkingService.markTeacherAttendance(actor, payload);
  }

  @MessagePattern(ACADEMIC_TEACHER_PATTERNS.EDIT)
  async editAttendance(
    @Payload() payload: EditAttendanceDto,
    @Actor() actor: ActorContext,
  ): Promise<AttendanceSessionResponse> {
    return this.attendanceMarkingService.editTeacherAttendance(actor, payload);
  }
}
