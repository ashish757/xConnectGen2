import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  ActorContext,
  CreateTeacherResponse,
  PaginatedResult,
  ResetTeacherCredentialsResponse,
  TeacherOption,
  TeacherResponse,
  USER_ADMIN_PATTERNS,
} from '@xconnect/contracts';
import { TeacherService } from './teacher.service';
import { CreateTeacherDto } from './dto/create-teacher.dto';
import { UpdateTeacherDto } from './dto/update-teacher.dto';
import { SetTeacherStatusDto } from './dto/set-teacher-status.dto';
import { ListTeachersDto } from './dto/list-teachers.dto';
import { ListTeacherOptionsDto } from './dto/list-teacher-options.dto';
import { GetByIdDto } from '../common/dto/get-by-id.dto';
import { AdminOnly, Actor, AllowedRoles } from '../common/decorators';
import { ErrorCode, Role } from '@xconnect/contracts';
import { RpcException } from '@nestjs/microservices';

@Controller()
export class TeacherController {
  constructor(private readonly teacherService: TeacherService) {}

  @AdminOnly()
  @MessagePattern(USER_ADMIN_PATTERNS.TEACHER.CREATE)
  async create(
    @Payload() dto: CreateTeacherDto,
    @Actor() actor: ActorContext,
  ): Promise<CreateTeacherResponse> {
    return this.teacherService.create({ ...dto, actor });
  }

  @AdminOnly()
  @MessagePattern(USER_ADMIN_PATTERNS.TEACHER.UPDATE)
  async update(
    @Payload() dto: UpdateTeacherDto,
    @Actor() actor: ActorContext,
  ): Promise<TeacherResponse> {
    return this.teacherService.update({ ...dto, actor });
  }

  @AllowedRoles(Role.SUPER_ADMIN, Role.TEACHER)
  @MessagePattern(USER_ADMIN_PATTERNS.TEACHER.GET)
  async get(
    @Payload() dto: GetByIdDto,
    @Actor() actor: ActorContext,
  ): Promise<TeacherResponse> {
    if (actor.role === Role.TEACHER && dto.id !== actor.userId) {
      throw new RpcException({
        code: ErrorCode.FORBIDDEN,
        message: 'Forbidden: cannot view other teacher profile',
      });
    }
    return this.teacherService.get(dto.id);
  }

  @AdminOnly()
  @MessagePattern(USER_ADMIN_PATTERNS.TEACHER.LIST)
  async list(
    @Payload() dto: ListTeachersDto,
    @Actor() actor: ActorContext,
  ): Promise<PaginatedResult<TeacherResponse>> {
    return this.teacherService.list({ ...dto, actor });
  }

  @AdminOnly()
  @MessagePattern(USER_ADMIN_PATTERNS.TEACHER.OPTIONS)
  async options(
    @Payload() dto: ListTeacherOptionsDto,
    @Actor() actor: ActorContext,
  ): Promise<TeacherOption[]> {
    return this.teacherService.getOptions({ ...dto, actor });
  }

  @AdminOnly()
  @MessagePattern(USER_ADMIN_PATTERNS.TEACHER.SET_STATUS)
  async setStatus(
    @Payload() dto: SetTeacherStatusDto,
    @Actor() actor: ActorContext,
  ): Promise<TeacherResponse> {
    return this.teacherService.setStatus(dto.id, dto.status, actor);
  }

  @AdminOnly()
  @MessagePattern(USER_ADMIN_PATTERNS.TEACHER.PROVISION)
  async provision(
    @Payload() dto: GetByIdDto,
    @Actor() actor: ActorContext,
  ): Promise<CreateTeacherResponse> {
    return this.teacherService.provision(dto.id, actor);
  }

  @AdminOnly()
  @MessagePattern(USER_ADMIN_PATTERNS.TEACHER.RESET_CREDENTIALS)
  async resetCredentials(
    @Payload() dto: GetByIdDto,
    @Actor() actor: ActorContext,
  ): Promise<ResetTeacherCredentialsResponse> {
    return this.teacherService.resetCredentials(dto.id, actor);
  }
}
