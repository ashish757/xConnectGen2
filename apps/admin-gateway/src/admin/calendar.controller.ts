import {
  Body,
  Controller,
  Delete,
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
  CalendarDayResponse,
  ListCalendarDaysResponse,
  SERVICES,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import {
  CreateCalendarDayDto,
  ListCalendarDaysQueryDto,
} from './dto/calendar.dto';

@Controller('admin/calendar')
export class CalendarController {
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
    @Body() dto: CreateCalendarDayDto,
  ): Promise<CalendarDayResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<CalendarDayResponse>(
          ACADEMIC_ADMIN_PATTERNS.CALENDAR_DAY.CREATE,
          {
            ...dto,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Delete(':id')
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ success: boolean; message: string }> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<{ success: boolean; message: string }>(
          ACADEMIC_ADMIN_PATTERNS.CALENDAR_DAY.REMOVE,
          {
            id,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListCalendarDaysQueryDto,
  ): Promise<ListCalendarDaysResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<ListCalendarDaysResponse>(
          ACADEMIC_ADMIN_PATTERNS.CALENDAR_DAY.LIST,
          {
            ...query,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get(':id')
  async get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CalendarDayResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<CalendarDayResponse>(ACADEMIC_ADMIN_PATTERNS.CALENDAR_DAY.GET, {
          id,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }
}
