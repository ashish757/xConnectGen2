import { Controller, UsePipes, ValidationPipe } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  DepartmentResponse,
  PaginatedResult,
  USER_ADMIN_PATTERNS,
} from '@xconnect/contracts';
import { DepartmentService } from './department.service';
import { CreateDepartmentDto } from './dto/create-department.dto';
import { UpdateDepartmentDto } from './dto/update-department.dto';
import { ListDepartmentsDto } from './dto/list-departments.dto';
import { GetByIdDto } from '../common/dto/get-by-id.dto';

@Controller()
export class DepartmentController {
  constructor(private readonly departmentService: DepartmentService) {}

  @MessagePattern(USER_ADMIN_PATTERNS.DEPARTMENT.CREATE)
  async create(
    @Payload() dto: CreateDepartmentDto,
  ): Promise<DepartmentResponse> {
    return this.departmentService.create(dto);
  }

  @MessagePattern(USER_ADMIN_PATTERNS.DEPARTMENT.UPDATE)
  async update(
    @Payload() dto: UpdateDepartmentDto,
  ): Promise<DepartmentResponse> {
    return this.departmentService.update(dto);
  }

  @MessagePattern(USER_ADMIN_PATTERNS.DEPARTMENT.GET)
  async get(@Payload() dto: GetByIdDto): Promise<DepartmentResponse> {
    return this.departmentService.get(dto.id);
  }

  @MessagePattern(USER_ADMIN_PATTERNS.DEPARTMENT.LIST)
  async list(
    @Payload() dto: ListDepartmentsDto,
  ): Promise<PaginatedResult<DepartmentResponse>> {
    return this.departmentService.list(dto);
  }
}
