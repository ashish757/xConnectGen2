import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { AuthenticatedUser, CurrentUser } from '@xconnect/common';
import {
  ACADEMIC_ADMIN_PATTERNS,
  ActorContext,
  GenerateLecturesResponse,
  LectureResponse,
  ListLecturesResponse,
  OverrideRevertDayResponse,
  SERVICES,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import {
  GenerateLecturesRangeDto,
  ListLecturesQueryDto,
} from './dto/lecture.dto';
import {
  AddExtraLectureDto,
  CancelLectureDto,
  ChangeRoomDto,
  ChangeSubjectDto,
  ChangeTeacherDto,
  MoveLectureDto,
  RevertDayDto,
  SwapLecturesDto,
} from './dto/override.dto';

@Controller('admin')
export class LectureController {
  private readonly defaultTimeoutMs: number;

  constructor(
    @Inject(SERVICES.ACADEMIC) private readonly academicClient: ClientProxy,
  ) {
    this.defaultTimeoutMs = process.env.TIMEOUT_MS
      ? parseInt(process.env.TIMEOUT_MS, 10)
      : 5000;
  }

  // --- Lecture Endpoints ---

  @Get('lectures')
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListLecturesQueryDto,
  ): Promise<ListLecturesResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    const fromDate = query.fromDate || query.date;
    const toDate = query.toDate || query.date;
    return firstValueFrom(
      this.academicClient
        .send<ListLecturesResponse>(ACADEMIC_ADMIN_PATTERNS.LECTURE.LIST, {
          ...query,
          ...(fromDate ? { fromDate } : {}),
          ...(toDate ? { toDate } : {}),
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Post('lectures/generate-range')
  async generateRange(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: GenerateLecturesRangeDto,
  ): Promise<GenerateLecturesResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<GenerateLecturesResponse>(
          ACADEMIC_ADMIN_PATTERNS.LECTURE.GENERATE_RANGE,
          {
            ...dto,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get('lectures/:id')
  async get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<LectureResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<LectureResponse>(ACADEMIC_ADMIN_PATTERNS.LECTURE.GET, {
          id,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  // --- Lecture Override Endpoints ---

  @Post('lectures/:id/override/change-teacher')
  async changeTeacher(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeTeacherDto,
  ): Promise<LectureResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<LectureResponse>(
          ACADEMIC_ADMIN_PATTERNS.OVERRIDE.CHANGE_TEACHER,
          {
            lectureId: id,
            teacherId: dto.teacherId,
            reason: dto.reason,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Post('lectures/:id/override/change-subject')
  async changeSubject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeSubjectDto,
  ): Promise<LectureResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<LectureResponse>(
          ACADEMIC_ADMIN_PATTERNS.OVERRIDE.CHANGE_SUBJECT,
          {
            lectureId: id,
            subjectId: dto.subjectId,
            reason: dto.reason,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Post('lectures/:id/override/change-room')
  async changeRoom(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeRoomDto,
  ): Promise<LectureResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<LectureResponse>(
          ACADEMIC_ADMIN_PATTERNS.OVERRIDE.CHANGE_ROOM,
          {
            lectureId: id,
            room: dto.room,
            roomLabel: dto.roomLabel,
            reason: dto.reason,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Post('lectures/:id/override/swap')
  async swapLectures(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SwapLecturesDto,
  ): Promise<{ lecture1: LectureResponse; lecture2: LectureResponse }> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    const lecture2Id = dto.targetLectureId || dto.lecture2Id;
    return firstValueFrom(
      this.academicClient
        .send<{ lecture1: LectureResponse; lecture2: LectureResponse }>(
          ACADEMIC_ADMIN_PATTERNS.OVERRIDE.SWAP_LECTURES,
          {
            lecture1Id: id,
            lecture2Id,
            reason: dto.reason,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Post('lectures/:id/override/move')
  async moveLecture(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MoveLectureDto,
  ): Promise<LectureResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<LectureResponse>(ACADEMIC_ADMIN_PATTERNS.OVERRIDE.MOVE_LECTURE, {
          lectureId: id,
          targetPeriodNumber: dto.targetPeriodNumber,
          reason: dto.reason,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Post('lectures/:id/override/cancel')
  async cancelLecture(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelLectureDto,
  ): Promise<LectureResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<LectureResponse>(
          ACADEMIC_ADMIN_PATTERNS.OVERRIDE.CANCEL_LECTURE,
          {
            lectureId: id,
            reason: dto.reason,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Post(['lectures/override/extra', 'overrides/extra'])
  async addExtraLecture(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AddExtraLectureDto,
  ): Promise<LectureResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<LectureResponse>(
          ACADEMIC_ADMIN_PATTERNS.OVERRIDE.ADD_EXTRA_LECTURE,
          {
            ...dto,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Post(['overrides/revert', 'lectures/override/revert'])
  async revertDay(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: RevertDayDto,
  ): Promise<OverrideRevertDayResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<OverrideRevertDayResponse>(
          ACADEMIC_ADMIN_PATTERNS.OVERRIDE.REVERT_DAY,
          {
            ...dto,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }
}
