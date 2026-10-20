import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  CreateTeacherResponse,
  PaginatedResult,
  ResetTeacherCredentialsResponse,
  TeacherResponse,
  USER_ADMIN_PATTERNS,
} from '@xconnect/contracts';
import { TeacherService } from './teacher.service';
import { CreateTeacherDto } from './dto/create-teacher.dto';
import { UpdateTeacherDto } from './dto/update-teacher.dto';
import { SetTeacherStatusDto } from './dto/set-teacher-status.dto';
import { ListTeachersDto } from './dto/list-teachers.dto';
import { GetByIdDto } from '../common/dto/get-by-id.dto';

@Controller()
export class TeacherController {
  constructor(private readonly teacherService: TeacherService) {}

  @MessagePattern(USER_ADMIN_PATTERNS.TEACHER.CREATE)
  async create(@Payload() dto: CreateTeacherDto): Promise<CreateTeacherResponse> {
    return this.teacherService.create(dto);
  }

  @MessagePattern(USER_ADMIN_PATTERNS.TEACHER.UPDATE)
  async update(@Payload() dto: UpdateTeacherDto): Promise<TeacherResponse> {
    return this.teacherService.update(dto);
  }

  @MessagePattern(USER_ADMIN_PATTERNS.TEACHER.GET)
  async get(@Payload() dto: GetByIdDto): Promise<TeacherResponse> {
    return this.teacherService.get(dto.id);
  }

  @MessagePattern(USER_ADMIN_PATTERNS.TEACHER.LIST)
  async list(
    @Payload() dto: ListTeachersDto,
  ): Promise<PaginatedResult<TeacherResponse>> {
    return this.teacherService.list(dto);
  }

  @MessagePattern(USER_ADMIN_PATTERNS.TEACHER.SET_STATUS)
  async setStatus(@Payload() dto: SetTeacherStatusDto): Promise<TeacherResponse> {
    return this.teacherService.setStatus(dto.id, dto.status);
  }

  @MessagePattern(USER_ADMIN_PATTERNS.TEACHER.PROVISION)
  async provision(@Payload() dto: GetByIdDto): Promise<CreateTeacherResponse> {
    return this.teacherService.provision(dto.id);
  }

  @MessagePattern(USER_ADMIN_PATTERNS.TEACHER.RESET_CREDENTIALS)
  async resetCredentials(
    @Payload() dto: GetByIdDto,
  ): Promise<ResetTeacherCredentialsResponse> {
    return this.teacherService.resetCredentials(dto.id);
  }
}
