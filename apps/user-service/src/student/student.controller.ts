import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  ActorContext,
  PaginatedResult,
  StudentResponse,
  USER_ADMIN_PATTERNS,
} from '@xconnect/contracts';
import { StudentService } from './student.service';
import { CreateStudentDto } from './dto/create-student.dto';
import { UpdateStudentDto } from './dto/update-student.dto';
import { SetStudentStatusDto } from './dto/set-student-status.dto';
import { ListStudentsDto } from './dto/list-students.dto';
import { GetByIdDto } from '../common/dto/get-by-id.dto';
import { AdminOnly, Actor } from '../common/decorators';

@AdminOnly()
@Controller()
export class StudentController {
  constructor(private readonly studentService: StudentService) {}

  @MessagePattern(USER_ADMIN_PATTERNS.STUDENT.CREATE)
  async create(
    @Payload() dto: CreateStudentDto,
    @Actor() actor: ActorContext,
  ): Promise<StudentResponse> {
    return this.studentService.create({ ...dto, actor });
  }

  @MessagePattern(USER_ADMIN_PATTERNS.STUDENT.UPDATE)
  async update(
    @Payload() dto: UpdateStudentDto,
    @Actor() actor: ActorContext,
  ): Promise<StudentResponse> {
    return this.studentService.update({ ...dto, actor });
  }

  @MessagePattern(USER_ADMIN_PATTERNS.STUDENT.GET)
  async get(
    @Payload() dto: GetByIdDto,
    @Actor() actor: ActorContext,
  ): Promise<StudentResponse> {
    return this.studentService.get(dto.id);
  }

  @MessagePattern(USER_ADMIN_PATTERNS.STUDENT.LIST)
  async list(
    @Payload() dto: ListStudentsDto,
    @Actor() actor: ActorContext,
  ): Promise<PaginatedResult<StudentResponse>> {
    return this.studentService.list({ ...dto, actor });
  }

  @MessagePattern(USER_ADMIN_PATTERNS.STUDENT.SET_STATUS)
  async setStatus(
    @Payload() dto: SetStudentStatusDto,
    @Actor() actor: ActorContext,
  ): Promise<StudentResponse> {
    return this.studentService.setStatus(dto.id, dto.status, actor);
  }

  @MessagePattern(USER_ADMIN_PATTERNS.STUDENT.PROVISION)
  async provision(
    @Payload() dto: GetByIdDto,
    @Actor() actor: ActorContext,
  ): Promise<StudentResponse> {
    return this.studentService.provision(dto.id, actor);
  }

  @MessagePattern(USER_ADMIN_PATTERNS.STUDENT.RESET_CREDENTIALS)
  async resetCredentials(
    @Payload() dto: GetByIdDto,
    @Actor() actor: ActorContext,
  ): Promise<StudentResponse> {
    return this.studentService.resetCredentials(dto.id, actor);
  }
}
