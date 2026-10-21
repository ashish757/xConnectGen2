import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  ACADEMIC_ADMIN_PATTERNS,
  ActorContext,
  CalendarDayResponse,
  ListCalendarDaysResponse,
} from '@xconnect/contracts';
import { CalendarDayService } from './calendar-day.service';
import { CreateCalendarDayDto } from './dto/create-calendar-day.dto';
import { RemoveCalendarDayDto } from './dto/remove-calendar-day.dto';
import { ListCalendarDaysDto } from './dto/list-calendar-days.dto';
import { GetCalendarDayDto } from './dto/get-calendar-day.dto';
import { AdminOnly, Actor } from '../common/decorators';

@AdminOnly()
@Controller()
export class CalendarDayAdminController {
  constructor(private readonly calendarDayService: CalendarDayService) {}

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.CALENDAR_DAY.CREATE)
  async create(
    @Payload() dto: CreateCalendarDayDto,
    @Actor() actor: ActorContext,
  ): Promise<CalendarDayResponse> {
    return this.calendarDayService.create({ ...dto, actor });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.CALENDAR_DAY.REMOVE)
  async remove(
    @Payload() dto: RemoveCalendarDayDto,
    @Actor() actor: ActorContext,
  ): Promise<{ id: string; restoredLecturesCount: number; message: string }> {
    return this.calendarDayService.remove({ ...dto, actor });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.CALENDAR_DAY.LIST)
  async list(
    @Payload() dto: ListCalendarDaysDto,
    @Actor() actor: ActorContext,
  ): Promise<ListCalendarDaysResponse> {
    return this.calendarDayService.list({ ...dto, actor });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.CALENDAR_DAY.GET)
  async get(
    @Payload() dto: GetCalendarDayDto,
    @Actor() actor: ActorContext,
  ): Promise<CalendarDayResponse> {
    return this.calendarDayService.get({ ...dto, actor });
  }
}
