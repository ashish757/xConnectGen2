import { Body, Controller, Get, Inject, Put } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { AuthenticatedUser, CurrentUser } from '@xconnect/common';
import {
  ACADEMIC_ADMIN_PATTERNS,
  ActorContext,
  DaySettingsResponse,
  SERVICES,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import { UpdateDaySettingsDto } from './dto/day-settings.dto';

@Controller('admin/day-settings')
export class DaySettingsController {
  private readonly defaultTimeoutMs: number;

  constructor(
    @Inject(SERVICES.ACADEMIC) private readonly academicClient: ClientProxy,
  ) {
    this.defaultTimeoutMs = process.env.TIMEOUT_MS
      ? parseInt(process.env.TIMEOUT_MS, 10)
      : 5000;
  }

  @Get()
  async get(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DaySettingsResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<DaySettingsResponse>(ACADEMIC_ADMIN_PATTERNS.DAY_SETTINGS.GET, {
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Put()
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateDaySettingsDto,
  ): Promise<DaySettingsResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<DaySettingsResponse>(ACADEMIC_ADMIN_PATTERNS.DAY_SETTINGS.UPDATE, {
          ...dto,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }
}
