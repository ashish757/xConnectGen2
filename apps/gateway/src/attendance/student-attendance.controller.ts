import { Controller, Get, Query } from '@nestjs/common';
import { AuthenticatedUser, CurrentUser, Roles } from '@xconnect/common';
import {
  Role,
  StudentAttendanceCalendarResponse,
  StudentAttendanceListResponse,
  StudentAttendanceSummaryResponse,
  StudentTimetableWeekResponse,
} from '@xconnect/contracts';
import { StudentAttendanceGatewayService } from './student-attendance.service';
import { StudentAttendanceSummaryQueryDto } from './dto/student-attendance-summary-query.dto';
import { StudentAttendanceCalendarQueryDto } from './dto/student-attendance-calendar-query.dto';
import { StudentAttendanceRecordsQueryDto } from './dto/student-attendance-records-query.dto';
import { StudentTimetableQueryDto } from './dto/student-timetable-query.dto';

@Roles(Role.STUDENT)
@Controller('me')
export class StudentAttendanceController {
  constructor(
    private readonly studentAttendanceService: StudentAttendanceGatewayService,
  ) {}

  @Get('attendance/summary')
  async getSummary(
    @Query() query: StudentAttendanceSummaryQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<StudentAttendanceSummaryResponse> {
    return this.studentAttendanceService.getSummary(query, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Get('attendance/calendar')
  async getCalendar(
    @Query() query: StudentAttendanceCalendarQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<StudentAttendanceCalendarResponse> {
    return this.studentAttendanceService.getCalendar(query, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Get('attendance/records')
  async getRecords(
    @Query() query: StudentAttendanceRecordsQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<StudentAttendanceListResponse> {
    return this.studentAttendanceService.getRecords(query, {
      userId: user.userId,
      role: user.role,
    });
  }

  @Get('timetable')
  async getTimetable(
    @Query() query: StudentTimetableQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<StudentTimetableWeekResponse> {
    return this.studentAttendanceService.getTimetable(query, {
      userId: user.userId,
      role: user.role,
    });
  }
}
