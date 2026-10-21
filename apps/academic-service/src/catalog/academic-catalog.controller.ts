import { Controller, Inject } from '@nestjs/common';
import { ClientProxy, MessagePattern, Payload, RpcException } from '@nestjs/microservices';
import {
  ACADEMIC_CATALOG_PATTERNS,
  ActorContext,
  BatchGroup,
  BellScheduleResponse,
  CatalogListSubjectsResponse,
  ErrorCode,
  Role,
  SERVICES,
  StudentMeResponse,
  TimetableResponse,
  USER_CATALOG_PATTERNS,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import { SubjectService } from '../subject/subject.service';
import { BellScheduleService } from '../bell-schedule/bell-schedule.service';
import { TimetableService } from '../timetable/timetable.service';
import { LectureService } from '../lecture/lecture.service';
import { CalendarDayService } from '../calendar-day/calendar-day.service';
import { CatalogGetBellScheduleDto } from './dto/catalog-get-bell-schedule.dto';
import { GetCatalogCurrentTimetableDto } from '../timetable/dto/get-catalog-current-timetable.dto';
import { CatalogListBatchLecturesDto } from '../lecture/dto/catalog-list-batch-lectures.dto';
import { CatalogListTeacherLecturesDto } from '../lecture/dto/catalog-list-teacher-lectures.dto';
import { CatalogListCalendarDaysDto } from '../calendar-day/dto/catalog-list-calendar-days.dto';
import { GetLectureDto } from '../lecture/dto/get-lecture.dto';
import { Actor, AllowedRoles } from '../common/decorators';

@AllowedRoles(Role.TEACHER, Role.STUDENT, Role.SUPER_ADMIN)
@Controller()
export class AcademicCatalogController {
  constructor(
    private readonly subjectService: SubjectService,
    private readonly bellScheduleService: BellScheduleService,
    private readonly timetableService: TimetableService,
    private readonly lectureService: LectureService,
    private readonly calendarDayService: CalendarDayService,
    @Inject(SERVICES.USER) private readonly userClient: ClientProxy,
  ) {}

  @MessagePattern(ACADEMIC_CATALOG_PATTERNS.SUBJECTS.LIST)
  async listSubjects(
    @Actor() actor: ActorContext,
  ): Promise<CatalogListSubjectsResponse> {
    return this.subjectService.listCatalog();
  }

  @MessagePattern(ACADEMIC_CATALOG_PATTERNS.BELL_SCHEDULE.GET)
  async getBellSchedule(
    @Payload() dto: CatalogGetBellScheduleDto,
    @Actor() actor: ActorContext,
  ): Promise<BellScheduleResponse> {
    let targetBatchGroup: BatchGroup | undefined = dto?.batchGroup;

    if (!targetBatchGroup) {
      if (actor.role === Role.STUDENT) {
        try {
          const studentInfo = await firstValueFrom(
            this.userClient
              .send<StudentMeResponse>(USER_CATALOG_PATTERNS.STUDENT.ME, { actor })
              .pipe(timeout(3000)),
          );

          if (!studentInfo || !studentInfo.batchGroup) {
            throw new RpcException({
              code: ErrorCode.NOT_FOUND,
              message: 'Student has no assigned batch group',
            });
          }

          targetBatchGroup = studentInfo.batchGroup as BatchGroup;
        } catch (err: any) {
          if (err instanceof RpcException) throw err;
          throw new RpcException({
            code: ErrorCode.NOT_FOUND,
            message: 'Unable to resolve student batch group',
          });
        }
      } else {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'batchGroup is required for non-student users',
        });
      }
    }

    return this.bellScheduleService.get(targetBatchGroup);
  }

  @MessagePattern(ACADEMIC_CATALOG_PATTERNS.TIMETABLE.GET_CURRENT)
  async getCurrentTimetable(
    @Payload() dto: GetCatalogCurrentTimetableDto,
    @Actor() actor: ActorContext,
  ): Promise<TimetableResponse | null> {
    let targetBatchId: string | undefined = dto?.batchId;

    if (!targetBatchId) {
      if (actor.role === Role.STUDENT) {
        try {
          const studentInfo = await firstValueFrom(
            this.userClient
              .send<StudentMeResponse>(USER_CATALOG_PATTERNS.STUDENT.ME, { actor })
              .pipe(timeout(3000)),
          );

          if (!studentInfo || !studentInfo.batchId) {
            throw new RpcException({
              code: ErrorCode.NOT_FOUND,
              message: 'Student has no assigned batch',
            });
          }

          targetBatchId = studentInfo.batchId;
        } catch (err: any) {
          if (err instanceof RpcException) throw err;
          throw new RpcException({
            code: ErrorCode.NOT_FOUND,
            message: 'Unable to resolve student batch',
          });
        }
      } else {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'batchId is required for non-student users',
        });
      }
    }

    return this.timetableService.getCurrentForBatch(targetBatchId);
  }

  @MessagePattern(ACADEMIC_CATALOG_PATTERNS.LECTURES.LIST_BY_BATCH)
  async listBatchLectures(
    @Payload() dto: CatalogListBatchLecturesDto,
    @Actor() actor: ActorContext,
  ): Promise<any[]> {
    let targetBatchId = dto?.batchId;

    if (!targetBatchId) {
      if (actor.role === Role.STUDENT) {
        try {
          const studentInfo = await firstValueFrom(
            this.userClient
              .send<StudentMeResponse>(USER_CATALOG_PATTERNS.STUDENT.ME, { actor })
              .pipe(timeout(3000)),
          );

          if (!studentInfo || !studentInfo.batchId) {
            throw new RpcException({
              code: ErrorCode.NOT_FOUND,
              message: 'Student has no assigned batch',
            });
          }

          targetBatchId = studentInfo.batchId;
        } catch (err: any) {
          if (err instanceof RpcException) throw err;
          throw new RpcException({
            code: ErrorCode.NOT_FOUND,
            message: 'Unable to resolve student batch',
          });
        }
      } else {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'batchId is required for non-student users',
        });
      }
    }

    return this.lectureService.listByBatch(
      targetBatchId,
      dto.fromDate,
      dto.toDate,
    );
  }

  @MessagePattern(ACADEMIC_CATALOG_PATTERNS.LECTURES.LIST_BY_TEACHER)
  async listTeacherLectures(
    @Payload() dto: CatalogListTeacherLecturesDto,
    @Actor() actor: ActorContext,
  ): Promise<any[]> {
    let targetTeacherId = dto?.teacherId;

    if (!targetTeacherId) {
      if (actor.role === Role.TEACHER) {
        targetTeacherId = actor.userId;
      } else {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'teacherId is required for non-teacher users',
        });
      }
    }

    return this.lectureService.listByTeacher(
      targetTeacherId,
      dto.fromDate,
      dto.toDate,
    );
  }

  @MessagePattern(ACADEMIC_CATALOG_PATTERNS.LECTURES.GET)
  async getLecture(
    @Payload() dto: GetLectureDto,
    @Actor() actor: ActorContext,
  ): Promise<any> {
    return this.lectureService.get({ ...dto, actor });
  }

  @MessagePattern(ACADEMIC_CATALOG_PATTERNS.CALENDAR_DAYS.LIST)
  async listCalendarDays(
    @Payload() dto: CatalogListCalendarDaysDto,
    @Actor() actor: ActorContext,
  ): Promise<any[]> {
    return this.calendarDayService.listCatalog(dto.fromDate, dto.toDate);
  }
}

