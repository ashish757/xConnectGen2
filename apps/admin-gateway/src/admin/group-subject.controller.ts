import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { AuthenticatedUser, CurrentUser } from '@xconnect/common';
import {
  ACADEMIC_ADMIN_PATTERNS,
  ActorContext,
  GroupSubjectItem,
  GroupSubjectsGroupView,
  InvalidSlotsReportResponse,
  SERVICES,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import {
  AddGroupSubjectDto,
  SetGroupSubjectsDto,
  SwapGroupSubjectsDto,
} from './dto/group-subject.dto';

@Controller('admin/group-subjects')
export class GroupSubjectController {
  private readonly defaultTimeoutMs: number;

  constructor(
    @Inject(SERVICES.ACADEMIC) private readonly academicClient: ClientProxy,
  ) {
    this.defaultTimeoutMs = process.env.TIMEOUT_MS
      ? parseInt(process.env.TIMEOUT_MS, 10)
      : 5000;
  }

  @Get()
  async listAll(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<GroupSubjectsGroupView[]> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<GroupSubjectsGroupView[]>(
          ACADEMIC_ADMIN_PATTERNS.GROUP_SUBJECTS.LIST_ALL,
          { actor },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get('report-invalid-slots')
  async reportInvalidSlots(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<InvalidSlotsReportResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<InvalidSlotsReportResponse>(
          ACADEMIC_ADMIN_PATTERNS.GROUP_SUBJECTS.REPORT_INVALID_SLOTS,
          { actor },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get(':batchGroupId')
  async get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('batchGroupId', ParseUUIDPipe) batchGroupId: string,
  ): Promise<GroupSubjectItem[]> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<GroupSubjectItem[]>(ACADEMIC_ADMIN_PATTERNS.GROUP_SUBJECTS.GET, {
          actor,
          batchGroupId,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Put(':batchGroupId')
  async set(
    @CurrentUser() user: AuthenticatedUser,
    @Param('batchGroupId', ParseUUIDPipe) batchGroupId: string,
    @Body() dto: SetGroupSubjectsDto,
  ): Promise<GroupSubjectItem[]> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<GroupSubjectItem[]>(ACADEMIC_ADMIN_PATTERNS.GROUP_SUBJECTS.SET, {
          actor,
          batchGroupId,
          subjectIds: dto.subjectIds,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Post('add')
  async add(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AddGroupSubjectDto,
  ): Promise<GroupSubjectItem[]> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<GroupSubjectItem[]>(ACADEMIC_ADMIN_PATTERNS.GROUP_SUBJECTS.ADD, {
          actor,
          batchGroupId: dto.batchGroupId,
          subjectId: dto.subjectId,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Post('swap')
  async swap(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SwapGroupSubjectsDto,
  ): Promise<{ success: boolean; message: string }> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<{ success: boolean; message: string }>(
          ACADEMIC_ADMIN_PATTERNS.GROUP_SUBJECTS.SWAP,
          {
            actor,
            group1Id: dto.group1Id,
            group2Id: dto.group2Id,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }
}
