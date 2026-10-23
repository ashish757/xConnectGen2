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
  ACADEMIC_ADMIN_PATTERNS,
  ActorContext,
  ListSubjectsResponse,
  SERVICES,
  SubjectResponse,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import {
  CreateSubjectDto,
  ListSubjectsQueryDto,
  SetSubjectActiveDto,
  SetSubjectStatusDto,
  UpdateSubjectDto,
} from './dto/subject.dto';

@Controller('admin/subjects')
export class SubjectController {
  private readonly defaultTimeoutMs: number;

  constructor(
    @Inject(SERVICES.ACADEMIC) private readonly academicClient: ClientProxy,
  ) {
    this.defaultTimeoutMs = process.env.TIMEOUT_MS
      ? parseInt(process.env.TIMEOUT_MS, 10)
      : 5000;
  }

  @Post()
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateSubjectDto,
  ): Promise<SubjectResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<SubjectResponse>(ACADEMIC_ADMIN_PATTERNS.SUBJECT.CREATE, {
          ...dto,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListSubjectsQueryDto,
  ): Promise<ListSubjectsResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<ListSubjectsResponse>(ACADEMIC_ADMIN_PATTERNS.SUBJECT.LIST, {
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
  ): Promise<SubjectResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<SubjectResponse>(ACADEMIC_ADMIN_PATTERNS.SUBJECT.GET, {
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
    @Body() dto: UpdateSubjectDto,
  ): Promise<SubjectResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<SubjectResponse>(ACADEMIC_ADMIN_PATTERNS.SUBJECT.UPDATE, {
          id,
          ...dto,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Patch(':id/active')
  async setActive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetSubjectActiveDto,
  ): Promise<SubjectResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<SubjectResponse>(ACADEMIC_ADMIN_PATTERNS.SUBJECT.SET_ACTIVE, {
          id,
          active: dto.active,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Patch(':id/status')
  async setStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetSubjectStatusDto,
  ): Promise<SubjectResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    const active = dto.active !== undefined ? dto.active : dto.status === 'ACTIVE';
    return firstValueFrom(
      this.academicClient
        .send<SubjectResponse>(ACADEMIC_ADMIN_PATTERNS.SUBJECT.SET_ACTIVE, {
          id,
          active,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }
}
