import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Put,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { AuthenticatedUser, CurrentUser } from '@xconnect/common';
import {
  ACADEMIC_ADMIN_PATTERNS,
  ActorContext,
  BatchGroup,
  BellScheduleResponse,
  ErrorCode,
  SERVICES,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import { ReplaceBellScheduleDto } from './dto/bell-schedule.dto';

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

  private validateBatchGroup(batchGroup: string): BatchGroup {
    if (!Object.values(BatchGroup).includes(batchGroup as BatchGroup)) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `batchGroup must be one of: ${Object.values(BatchGroup).join(', ')}`,
      });
    }
    return batchGroup as BatchGroup;
  }

  @Get(':batchGroup')
  async get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('batchGroup') batchGroupParam: string,
  ): Promise<BellScheduleResponse> {
    const batchGroup = this.validateBatchGroup(batchGroupParam);
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<BellScheduleResponse>(ACADEMIC_ADMIN_PATTERNS.BELL_SCHEDULE.GET, {
          batchGroup,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Put(':batchGroup')
  async replace(
    @CurrentUser() user: AuthenticatedUser,
    @Param('batchGroup') batchGroupParam: string,
    @Body() dto: ReplaceBellScheduleDto,
  ): Promise<BellScheduleResponse> {
    const batchGroup = this.validateBatchGroup(batchGroupParam);
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<BellScheduleResponse>(
          ACADEMIC_ADMIN_PATTERNS.BELL_SCHEDULE.REPLACE,
          {
            batchGroup,
            periods: dto.periods,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }
}
