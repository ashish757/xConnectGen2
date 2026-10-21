import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  ACADEMIC_STUDENT_PATTERNS,
  ActorContext,
  Role,
  StudentAttendanceCalendarResponse,
  StudentAttendanceListResponse,
  StudentAttendanceSummaryResponse,
  StudentTimetableWeekResponse,
} from '@xconnect/contracts';
import { StudentAttendanceService } from './student-attendance.service';
import { StudentAttendanceSummaryDto } from './dto/student-attendance-summary.dto';
import { StudentAttendanceCalendarDto } from './dto/student-attendance-calendar.dto';
import { StudentAttendanceListDto } from './dto/student-attendance-list.dto';
import { StudentTimetableWeekDto } from './dto/student-timetable-week.dto';
import { Actor, AllowedRoles } from '../common/decorators';

@AllowedRoles(Role.STUDENT)
@Controller()
export class StudentAttendanceController {
  constructor(
    private readonly studentAttendanceService: StudentAttendanceService,
  ) {}

  @MessagePattern(ACADEMIC_STUDENT_PATTERNS.SUMMARY)
  async getSummary(
    @Payload() payload: StudentAttendanceSummaryDto,
    @Actor() actor: ActorContext,
  ): Promise<StudentAttendanceSummaryResponse> {
    return this.studentAttendanceService.getSummary(actor, payload);
  }

  @MessagePattern(ACADEMIC_STUDENT_PATTERNS.CALENDAR)
  async getCalendar(
    @Payload() payload: StudentAttendanceCalendarDto,
    @Actor() actor: ActorContext,
  ): Promise<StudentAttendanceCalendarResponse> {
    return this.studentAttendanceService.getCalendar(actor, payload);
  }

  @MessagePattern(ACADEMIC_STUDENT_PATTERNS.LIST)
  async getList(
    @Payload() payload: StudentAttendanceListDto,
    @Actor() actor: ActorContext,
  ): Promise<StudentAttendanceListResponse> {
    return this.studentAttendanceService.getList(actor, payload);
  }

  @MessagePattern(ACADEMIC_STUDENT_PATTERNS.TIMETABLE_WEEK)
  async getTimetableWeek(
    @Payload() payload: StudentTimetableWeekDto,
    @Actor() actor: ActorContext,
  ): Promise<StudentTimetableWeekResponse> {
    return this.studentAttendanceService.getTimetableWeek(actor, payload);
  }
}
