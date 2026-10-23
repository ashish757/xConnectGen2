import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  ACADEMIC_ADMIN_PATTERNS,
  ActorContext,
  BellScheduleResponse,
} from '@xconnect/contracts';
import { BellScheduleService } from './bell-schedule.service';
import { GetBellScheduleDto } from './dto/get-bell-schedule.dto';
import { ReplaceBellScheduleDto } from './dto/replace-bell-schedule.dto';
import { CopyBellScheduleDto } from './dto/copy-bell-schedule.dto';
import { AdminOnly, Actor } from '../common/decorators';

@AdminOnly()
@Controller()
export class BellScheduleAdminController {
  constructor(private readonly bellScheduleService: BellScheduleService) {}

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.BELL_SCHEDULE.GET)
  async get(
    @Payload() dto: GetBellScheduleDto,
    @Actor() actor: ActorContext,
  ): Promise<BellScheduleResponse> {
    return this.bellScheduleService.get(dto);
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.BELL_SCHEDULE.REPLACE)
  async replace(
    @Payload() dto: ReplaceBellScheduleDto,
    @Actor() actor: ActorContext,
  ): Promise<BellScheduleResponse> {
    return this.bellScheduleService.replace({ ...dto, actor });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.BELL_SCHEDULE.COPY)
  async copy(
    @Payload() dto: CopyBellScheduleDto,
    @Actor() actor: ActorContext,
  ): Promise<BellScheduleResponse> {
    return this.bellScheduleService.copy({ ...dto, actor });
  }
}
