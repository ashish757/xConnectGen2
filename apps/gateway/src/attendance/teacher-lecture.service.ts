import { Inject, Injectable } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import {
  ACADEMIC_TEACHER_PATTERNS,
  ActorContext,
  AttendanceSessionResponse,
  LectureRosterResponse,
  SERVICES,
  TeacherLectureItem,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import { TeacherLecturesRangeQueryDto } from './dto/teacher-lectures-range-query.dto';
import { MarkAttendanceRequestDto } from './dto/mark-attendance-request.dto';
import { EditAttendanceRequestDto } from './dto/edit-attendance-request.dto';

@Injectable()
export class TeacherLectureGatewayService {
  private readonly defaultTimeoutMs: number;

  constructor(
    @Inject(SERVICES.ACADEMIC) private readonly academicClient: ClientProxy,
  ) {
    this.defaultTimeoutMs = process.env.TIMEOUT_MS
      ? parseInt(process.env.TIMEOUT_MS, 10)
      : 5000;
  }

  async getLecturesToday(actor: ActorContext): Promise<TeacherLectureItem[]> {
    return firstValueFrom(
      this.academicClient
        .send<TeacherLectureItem[]>(ACADEMIC_TEACHER_PATTERNS.LECTURES_TODAY, {
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async getLecturesPending(actor: ActorContext): Promise<TeacherLectureItem[]> {
    return firstValueFrom(
      this.academicClient
        .send<TeacherLectureItem[]>(
          ACADEMIC_TEACHER_PATTERNS.LECTURES_PENDING,
          {
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async getLecturesRange(
    query: TeacherLecturesRangeQueryDto,
    actor: ActorContext,
  ): Promise<TeacherLectureItem[]> {
    return firstValueFrom(
      this.academicClient
        .send<TeacherLectureItem[]>(ACADEMIC_TEACHER_PATTERNS.LECTURES_RANGE, {
          actor,
          ...query,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async getLectureRoster(
    lectureId: string,
    actor: ActorContext,
  ): Promise<LectureRosterResponse> {
    return firstValueFrom(
      this.academicClient
        .send<LectureRosterResponse>(ACADEMIC_TEACHER_PATTERNS.LECTURE_ROSTER, {
          actor,
          lectureId,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async markAttendance(
    lectureId: string,
    dto: MarkAttendanceRequestDto,
    actor: ActorContext,
  ): Promise<AttendanceSessionResponse> {
    return firstValueFrom(
      this.academicClient
        .send<AttendanceSessionResponse>(ACADEMIC_TEACHER_PATTERNS.MARK, {
          actor,
          lectureId,
          records: dto.records,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  async editAttendance(
    lectureId: string,
    dto: EditAttendanceRequestDto,
    actor: ActorContext,
  ): Promise<AttendanceSessionResponse> {
    return firstValueFrom(
      this.academicClient
        .send<AttendanceSessionResponse>(ACADEMIC_TEACHER_PATTERNS.EDIT, {
          actor,
          lectureId,
          expectedVersion: dto.expectedVersion,
          changes: dto.changes,
          reason: dto.reason,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }
}
