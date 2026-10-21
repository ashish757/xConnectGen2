import { Inject, Injectable } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import {
  ACADEMIC_STUDENT_PATTERNS,
  ActorContext,
  SERVICES,
  StudentAttendanceCalendarResponse,
  StudentAttendanceListResponse,
  StudentAttendanceSummaryResponse,
  StudentTimetableWeekResponse,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import { StudentAttendanceSummaryQueryDto } from './dto/student-attendance-summary-query.dto';
import { StudentAttendanceCalendarQueryDto } from './dto/student-attendance-calendar-query.dto';
import { StudentAttendanceRecordsQueryDto } from './dto/student-attendance-records-query.dto';
import { StudentTimetableQueryDto } from './dto/student-timetable-query.dto';

@Injectable()
export class StudentAttendanceGatewayService {
  private readonly defaultTimeoutMs: number;

  constructor(
    @Inject(SERVICES.ACADEMIC) private readonly academicClient: ClientProxy,
  ) {
    this.defaultTimeoutMs = process.env.TIMEOUT_MS
      ? parseInt(process.env.TIMEOUT_MS, 10)
      : 5000;
  }

  async getSummary(
    query: StudentAttendanceSummaryQueryDto,
    actor: ActorContext,
  ): Promise<StudentAttendanceSummaryResponse> {
    return firstValueFrom(
      this.academicClient
        .send<StudentAttendanceSummaryResponse>(
          ACADEMIC_STUDENT_PATTERNS.SUMMARY,
          {
            actor,
            ...query,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async getCalendar(
    query: StudentAttendanceCalendarQueryDto,
    actor: ActorContext,
  ): Promise<StudentAttendanceCalendarResponse> {
    return firstValueFrom(
      this.academicClient
        .send<StudentAttendanceCalendarResponse>(
          ACADEMIC_STUDENT_PATTERNS.CALENDAR,
          {
            actor,
            ...query,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async getRecords(
    query: StudentAttendanceRecordsQueryDto,
    actor: ActorContext,
  ): Promise<StudentAttendanceListResponse> {
    return firstValueFrom(
      this.academicClient
        .send<StudentAttendanceListResponse>(ACADEMIC_STUDENT_PATTERNS.LIST, {
          actor,
          ...query,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async getTimetable(
    query: StudentTimetableQueryDto,
    actor: ActorContext,
  ): Promise<StudentTimetableWeekResponse> {
    return firstValueFrom(
      this.academicClient
        .send<StudentTimetableWeekResponse>(
          ACADEMIC_STUDENT_PATTERNS.TIMETABLE_WEEK,
          {
            actor,
            ...query,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }
}
