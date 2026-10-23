import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  ACADEMIC_ADMIN_PATTERNS,
  ActorContext,
  DaySettingsResponse,
} from '@xconnect/contracts';
import { DaySettingsService } from './day-settings.service';
import { UpdateDaySettingsDto } from './dto/day-settings.dto';
import { AdminOnly, Actor } from '../common/decorators';

@AdminOnly()
@Controller()
export class DaySettingsAdminController {
  constructor(private readonly daySettingsService: DaySettingsService) {}

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.DAY_SETTINGS.GET)
  async get(): Promise<DaySettingsResponse> {
    return this.daySettingsService.getSettings();
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.DAY_SETTINGS.UPDATE)
  async update(
    @Payload() dto: UpdateDaySettingsDto,
    @Actor() actor: ActorContext,
  ): Promise<DaySettingsResponse> {
    return this.daySettingsService.updateSettings({ ...dto, actor });
  }
}
