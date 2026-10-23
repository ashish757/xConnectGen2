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
  CreateTeacherResponse,
  PaginatedResult,
  ResetTeacherCredentialsResponse,
  SERVICES,
  TeacherOption,
  TeacherResponse,
  USER_ADMIN_PATTERNS,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import {
  CreateTeacherDto,
  ListTeacherOptionsQueryDto,
  ListTeachersQueryDto,
  SetTeacherStatusDto,
  UpdateTeacherDto,
} from './dto/teacher.dto';

@Controller('admin/teachers')
export class TeacherController {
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
    @Body() dto: CreateTeacherDto,
  ): Promise<CreateTeacherResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send<CreateTeacherResponse>(USER_ADMIN_PATTERNS.TEACHER.CREATE, {
          ...dto,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListTeachersQueryDto,
  ): Promise<PaginatedResult<TeacherResponse>> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send<PaginatedResult<TeacherResponse>>(
          USER_ADMIN_PATTERNS.TEACHER.LIST,
          {
            ...query,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get('options')
  async options(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListTeacherOptionsQueryDto,
  ): Promise<TeacherOption[]> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send<TeacherOption[]>(USER_ADMIN_PATTERNS.TEACHER.OPTIONS, {
          ...query,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get(':id')
  async get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TeacherResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send<TeacherResponse>(USER_ADMIN_PATTERNS.TEACHER.GET, {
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
    @Body() dto: UpdateTeacherDto,
  ): Promise<TeacherResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send<TeacherResponse>(USER_ADMIN_PATTERNS.TEACHER.UPDATE, {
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
    @Body() dto: SetTeacherStatusDto,
  ): Promise<TeacherResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send<TeacherResponse>(USER_ADMIN_PATTERNS.TEACHER.SET_STATUS, {
          ...dto,
          id,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Post(':id/provision')
  async provision(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TeacherResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send<TeacherResponse>(USER_ADMIN_PATTERNS.TEACHER.PROVISION, {
          id,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Post(':id/reset-credentials')
  async resetCredentials(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ResetTeacherCredentialsResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.userClient
        .send<ResetTeacherCredentialsResponse>(
          USER_ADMIN_PATTERNS.TEACHER.RESET_CREDENTIALS,
          {
            id,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }
}
