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
import { CatalogGetBellScheduleDto } from './dto/catalog-get-bell-schedule.dto';
import { GetCatalogCurrentTimetableDto } from '../timetable/dto/get-catalog-current-timetable.dto';
import { Actor, AllowedRoles } from '../common/decorators';

@AllowedRoles(Role.TEACHER, Role.STUDENT, Role.SUPER_ADMIN)
@Controller()
export class AcademicCatalogController {
  constructor(
    private readonly subjectService: SubjectService,
    private readonly bellScheduleService: BellScheduleService,
    private readonly timetableService: TimetableService,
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
}

