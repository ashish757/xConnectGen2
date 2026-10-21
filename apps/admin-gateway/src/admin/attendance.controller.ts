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
  AttendanceEditLogItem,
  AttendancePolicyDto,
  AttendanceSessionResponse,
  SERVICES,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import {
  AdminEditAttendanceBodyDto,
  AdminMarkAttendanceBodyDto,
  UpdateAttendancePolicyBodyDto,
} from './dto/attendance.dto';

@Controller('admin/attendance')
export class AttendanceController {
  private readonly defaultTimeoutMs: number;

  constructor(
    @Inject(SERVICES.ACADEMIC) private readonly academicClient: ClientProxy,
  ) {
    this.defaultTimeoutMs = process.env.TIMEOUT_MS
      ? parseInt(process.env.TIMEOUT_MS, 10)
      : 5000;
  }

  @Post(':lectureId/mark')
  async markOverride(
    @CurrentUser() user: AuthenticatedUser,
    @Param('lectureId', new ParseUUIDPipe()) lectureId: string,
    @Body() dto: AdminMarkAttendanceBodyDto,
  ): Promise<AttendanceSessionResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<AttendanceSessionResponse>(
          ACADEMIC_ADMIN_PATTERNS.ATTENDANCE.MARK,
          {
            ...dto,
            lectureId,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Put(':lectureId/edit')
  async editOverride(
    @CurrentUser() user: AuthenticatedUser,
    @Param('lectureId', new ParseUUIDPipe()) lectureId: string,
    @Body() dto: AdminEditAttendanceBodyDto,
  ): Promise<AttendanceSessionResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<AttendanceSessionResponse>(
          ACADEMIC_ADMIN_PATTERNS.ATTENDANCE.EDIT,
          {
            ...dto,
            lectureId,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get(':lectureId/history')
  async getHistory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('lectureId', new ParseUUIDPipe()) lectureId: string,
  ): Promise<AttendanceEditLogItem[]> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<AttendanceEditLogItem[]>(
          ACADEMIC_ADMIN_PATTERNS.ATTENDANCE.HISTORY,
          {
            lectureId,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get('policy')
  async getPolicy(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<AttendancePolicyDto> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<AttendancePolicyDto>(
          ACADEMIC_ADMIN_PATTERNS.ATTENDANCE.POLICY_GET,
          {
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Put('policy')
  async updatePolicy(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateAttendancePolicyBodyDto,
  ): Promise<AttendancePolicyDto> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<AttendancePolicyDto>(
          ACADEMIC_ADMIN_PATTERNS.ATTENDANCE.POLICY_UPDATE,
          {
            ...dto,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }
}
