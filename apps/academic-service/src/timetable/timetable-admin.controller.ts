import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  ACADEMIC_ADMIN_PATTERNS,
  ActorContext,
  ListTimetablesResponse,
  TimetableResponse,
  TimetableSlotResponse,
} from '@xconnect/contracts';
import { TimetableService } from './timetable.service';
import { CreateTimetableDto } from './dto/create-timetable.dto';
import { UpdateTimetableDto } from './dto/update-timetable.dto';
import { GetTimetableDto } from './dto/get-timetable.dto';
import { ListTimetablesDto } from './dto/list-timetables.dto';
import { SetTimetableStatusDto } from './dto/set-timetable-status.dto';
import { AddSlotDto } from './dto/add-slot.dto';
import { UpdateSlotDto } from './dto/update-slot.dto';
import { RemoveSlotDto } from './dto/remove-slot.dto';
import { ReplaceAllSlotsDto } from './dto/replace-all-slots.dto';
import { AdminOnly, Actor } from '../common/decorators';

@AdminOnly()
@Controller()
export class TimetableAdminController {
  constructor(private readonly timetableService: TimetableService) {}

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.TIMETABLE.CREATE)
  async create(
    @Payload() dto: CreateTimetableDto,
    @Actor() actor: ActorContext,
  ): Promise<TimetableResponse> {
    return this.timetableService.create({ ...dto, actor });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.TIMETABLE.UPDATE)
  async update(
    @Payload() dto: UpdateTimetableDto,
    @Actor() actor: ActorContext,
  ): Promise<TimetableResponse> {
    return this.timetableService.update({ ...dto, actor });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.TIMETABLE.DELETE)
  async delete(
    @Payload() payload: { id: string },
    @Actor() actor: ActorContext,
  ): Promise<{ success: boolean; message: string }> {
    return this.timetableService.deleteTimetable({ id: payload.id, actor });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.TIMETABLE.GET)
  async get(
    @Payload() dto: GetTimetableDto,
    @Actor() actor: ActorContext,
  ): Promise<TimetableResponse> {
    return this.timetableService.get({ ...dto, actor });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.TIMETABLE.LIST)
  async list(
    @Payload() dto: ListTimetablesDto,
    @Actor() actor: ActorContext,
  ): Promise<ListTimetablesResponse> {
    return this.timetableService.list({ ...dto, actor });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.TIMETABLE.LIST_NEEDING_REVIEW)
  async listNeedingReview(
    @Actor() actor: ActorContext,
  ): Promise<ListTimetablesResponse> {
    return this.timetableService.listNeedingReview(actor);
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.TIMETABLE.SET_STATUS)
  async setStatus(
    @Payload() dto: SetTimetableStatusDto,
    @Actor() actor: ActorContext,
  ): Promise<TimetableResponse> {
    return this.timetableService.setStatus({ ...dto, actor });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.SLOT.ADD)
  async addSlot(
    @Payload() dto: AddSlotDto,
    @Actor() actor: ActorContext,
  ): Promise<TimetableSlotResponse> {
    return this.timetableService.addSlot({ ...dto, actor });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.SLOT.UPDATE)
  async updateSlot(
    @Payload() dto: UpdateSlotDto,
    @Actor() actor: ActorContext,
  ): Promise<TimetableSlotResponse> {
    return this.timetableService.updateSlot({ ...dto, actor });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.SLOT.REMOVE)
  async removeSlot(
    @Payload() dto: RemoveSlotDto,
    @Actor() actor: ActorContext,
  ): Promise<{ success: boolean }> {
    return this.timetableService.removeSlot({ ...dto, actor });
  }

  @MessagePattern(ACADEMIC_ADMIN_PATTERNS.SLOT.REPLACE_ALL)
  async replaceAllSlots(
    @Payload() dto: ReplaceAllSlotsDto,
    @Actor() actor: ActorContext,
  ): Promise<TimetableResponse> {
    return this.timetableService.replaceAllSlots({ ...dto, actor });
  }
}
