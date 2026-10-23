import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { AuthenticatedUser, CurrentUser } from '@xconnect/common';
import {
  ActorContext,
  DepartmentResponse,
  PaginatedResult,
  SERVICES,
  USER_ADMIN_PATTERNS,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import {
  CreateDepartmentDto,
  ListDepartmentsQueryDto,
  SetDepartmentStatusDto,
  UpdateDepartmentDto,
} from './dto/department.dto';

@Controller('admin/departments')
export class DepartmentController {
  private readonly defaultTimeoutMs: number;

  constructor(
    @Inject(SERVICES.USER) private readonly userClient: ClientProxy,
  ) {
    this.defaultTimeoutMs = process.env.TIMEOUT_MS
      ? parseInt(process.env.TIMEOUT_MS, 10)
      : 5000;
  }

  @Post()
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateDepartmentDto,
  ): Promise<DepartmentResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send<DepartmentResponse>(USER_ADMIN_PATTERNS.DEPARTMENT.CREATE, {
          ...dto,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListDepartmentsQueryDto,
  ): Promise<PaginatedResult<DepartmentResponse>> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send<PaginatedResult<DepartmentResponse>>(
          USER_ADMIN_PATTERNS.DEPARTMENT.LIST,
          {
            ...query,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get(':id')
  async get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<DepartmentResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send<DepartmentResponse>(USER_ADMIN_PATTERNS.DEPARTMENT.GET, {
          id,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDepartmentDto,
  ): Promise<DepartmentResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send<DepartmentResponse>(USER_ADMIN_PATTERNS.DEPARTMENT.UPDATE, {
          ...dto,
          id,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Patch(':id/status')
  async setStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetDepartmentStatusDto,
  ): Promise<DepartmentResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send<DepartmentResponse>(USER_ADMIN_PATTERNS.DEPARTMENT.SET_STATUS, {
          id,
          status: dto.status,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }
}
