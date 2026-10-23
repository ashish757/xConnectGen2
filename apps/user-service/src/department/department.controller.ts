import { Controller, UsePipes, ValidationPipe } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  ActorContext,
  DepartmentResponse,
  PaginatedResult,
  USER_ADMIN_PATTERNS,
} from '@xconnect/contracts';
import { DepartmentService } from './department.service';
import { CreateDepartmentDto } from './dto/create-department.dto';
import { UpdateDepartmentDto } from './dto/update-department.dto';
import { ListDepartmentsDto } from './dto/list-departments.dto';
import { SetDepartmentStatusDto } from './dto/set-department-status.dto';
import { GetByIdDto } from '../common/dto/get-by-id.dto';
import { AdminOnly, Actor } from '../common/decorators';

@AdminOnly()
@Controller()
export class DepartmentController {
  constructor(private readonly departmentService: DepartmentService) {}

  @MessagePattern(USER_ADMIN_PATTERNS.DEPARTMENT.CREATE)
  async create(
    @Payload() dto: CreateDepartmentDto,
    @Actor() actor: ActorContext,
  ): Promise<DepartmentResponse> {
    return this.departmentService.create({ ...dto, actor });
  }

  @MessagePattern(USER_ADMIN_PATTERNS.DEPARTMENT.UPDATE)
  async update(
    @Payload() dto: UpdateDepartmentDto,
    @Actor() actor: ActorContext,
  ): Promise<DepartmentResponse> {
    return this.departmentService.update({ ...dto, actor });
  }

  @MessagePattern(USER_ADMIN_PATTERNS.DEPARTMENT.GET)
  async get(
    @Payload() dto: GetByIdDto,
    @Actor() actor: ActorContext,
  ): Promise<DepartmentResponse> {
    return this.departmentService.get(dto.id);
  }

  @MessagePattern(USER_ADMIN_PATTERNS.DEPARTMENT.SET_STATUS)
  async setStatus(
    @Payload() dto: SetDepartmentStatusDto,
    @Actor() actor: ActorContext,
  ): Promise<DepartmentResponse> {
    return this.departmentService.setStatus({ ...dto, actor });
  }

  @MessagePattern(USER_ADMIN_PATTERNS.DEPARTMENT.LIST)
  async list(
    @Payload() dto: ListDepartmentsDto,
    @Actor() actor: ActorContext,
  ): Promise<PaginatedResult<DepartmentResponse>> {
    return this.departmentService.list({ ...dto, actor });
  }
}

