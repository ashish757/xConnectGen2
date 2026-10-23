import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { AuthenticatedUser, CurrentUser } from '@xconnect/common';
import {
  ACADEMIC_ADMIN_PATTERNS,
  ActorContext,
  BatchGroup,
  BellScheduleResponse,
  SERVICES,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import { CopyBellScheduleDto, ReplaceBellScheduleDto } from './dto/bell-schedule.dto';

@Controller('admin/bell-schedules')
export class BellScheduleController {
  private readonly defaultTimeoutMs: number;

  constructor(
    @Inject(SERVICES.ACADEMIC) private readonly academicClient: ClientProxy,
  ) {
    this.defaultTimeoutMs = process.env.TIMEOUT_MS
      ? parseInt(process.env.TIMEOUT_MS, 10)
      : 5000;
  }

  @Post('copy')
  async copy(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CopyBellScheduleDto,
  ): Promise<BellScheduleResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<BellScheduleResponse>(ACADEMIC_ADMIN_PATTERNS.BELL_SCHEDULE.COPY, {
          sourceGroupId: dto.sourceGroupId,
          targetGroupId: dto.targetGroupId,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get(':idOrGroup')
  async get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('idOrGroup') idOrGroup: string,
  ): Promise<BellScheduleResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    const payload = idOrGroup.includes('-')
      ? { batchGroupId: idOrGroup, actor }
      : { batchGroup: idOrGroup as BatchGroup, actor };
    return firstValueFrom(
      this.academicClient
        .send<BellScheduleResponse>(ACADEMIC_ADMIN_PATTERNS.BELL_SCHEDULE.GET, payload)
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Put(':idOrGroup')
  async replace(
    @CurrentUser() user: AuthenticatedUser,
    @Param('idOrGroup') idOrGroup: string,
    @Body() dto: ReplaceBellScheduleDto,
  ): Promise<BellScheduleResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    const payload = idOrGroup.includes('-')
      ? { batchGroupId: idOrGroup, periods: dto.periods, actor }
      : { batchGroup: idOrGroup as BatchGroup, periods: dto.periods, actor };
    return firstValueFrom(
      this.academicClient
        .send<BellScheduleResponse>(
          ACADEMIC_ADMIN_PATTERNS.BELL_SCHEDULE.REPLACE,
          payload,
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }
}
