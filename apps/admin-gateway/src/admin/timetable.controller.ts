import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { AuthenticatedUser, CurrentUser } from '@xconnect/common';
import {
  ACADEMIC_ADMIN_PATTERNS,
  ActorContext,
  ApplyTimetableFromResponse,
  PaginatedResult,
  SERVICES,
  TimetableResponse,
  TimetableSlotResponse,
} from '@xconnect/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import {
  ApplyTimetableFromDto,
  CreateTimetableDto,
  ListTimetablesQueryDto,
  SetTimetableStatusDto,
  UpdateTimetableDto,
} from './dto/timetable.dto';
import {
  AddSlotDto,
  ReplaceAllSlotsDto,
  UpdateSlotDto,
} from './dto/slot.dto';

@Controller('admin/timetables')
export class TimetableController {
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
    @Body() dto: CreateTimetableDto,
  ): Promise<TimetableResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<TimetableResponse>(ACADEMIC_ADMIN_PATTERNS.TIMETABLE.CREATE, {
          ...dto,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListTimetablesQueryDto,
  ): Promise<PaginatedResult<TimetableResponse>> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<PaginatedResult<TimetableResponse>>(
          ACADEMIC_ADMIN_PATTERNS.TIMETABLE.LIST,
          {
            ...query,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get('needing-review')
  async listNeedingReview(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedResult<TimetableResponse>> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<PaginatedResult<TimetableResponse>>(
          ACADEMIC_ADMIN_PATTERNS.TIMETABLE.LIST_NEEDING_REVIEW,
          { actor },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Get(':id')
  async get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TimetableResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<TimetableResponse>(ACADEMIC_ADMIN_PATTERNS.TIMETABLE.GET, {
          id,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTimetableDto,
  ): Promise<TimetableResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<TimetableResponse>(ACADEMIC_ADMIN_PATTERNS.TIMETABLE.UPDATE, {
          id,
          ...dto,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Delete(':id')
  async deleteTimetable(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ success: boolean; message: string }> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<{ success: boolean; message: string }>(
          ACADEMIC_ADMIN_PATTERNS.TIMETABLE.DELETE,
          {
            id,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Patch(':id/status')
  async setStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetTimetableStatusDto,
  ): Promise<TimetableResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<TimetableResponse>(ACADEMIC_ADMIN_PATTERNS.TIMETABLE.SET_STATUS, {
          id,
          status: dto.status,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Post(':id/apply-from')
  async applyFrom(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApplyTimetableFromDto,
  ): Promise<ApplyTimetableFromResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<ApplyTimetableFromResponse>(
          ACADEMIC_ADMIN_PATTERNS.TIMETABLE.APPLY_FROM,
          {
            timetableId: id,
            fromDate: dto.fromDate,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  // --- Slots Sub-Routes ---

  @Post(':id/slots')
  async addSlot(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) timetableId: string,
    @Body() dto: AddSlotDto,
  ): Promise<TimetableSlotResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<TimetableSlotResponse>(ACADEMIC_ADMIN_PATTERNS.SLOT.ADD, {
          timetableId,
          ...dto,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Patch(':id/slots/:slotId')
  async updateSlot(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) timetableId: string,
    @Param('slotId', ParseUUIDPipe) slotId: string,
    @Body() dto: UpdateSlotDto,
  ): Promise<TimetableSlotResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<TimetableSlotResponse>(ACADEMIC_ADMIN_PATTERNS.SLOT.UPDATE, {
          id: slotId,
          timetableId,
          ...dto,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Delete(':id/slots/:slotId')
  async removeSlot(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) timetableId: string,
    @Param('slotId', ParseUUIDPipe) slotId: string,
  ): Promise<{ success: boolean; message: string }> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<{ success: boolean; message: string }>(
          ACADEMIC_ADMIN_PATTERNS.SLOT.REMOVE,
          {
            id: slotId,
            timetableId,
            actor,
          },
        )
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }

  @Put(':id/slots/replace-all')
  async replaceAllSlots(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) timetableId: string,
    @Body() dto: ReplaceAllSlotsDto,
  ): Promise<TimetableResponse> {
    const actor: ActorContext = { userId: user.userId, role: user.role };
    return firstValueFrom(
      this.academicClient
        .send<TimetableResponse>(ACADEMIC_ADMIN_PATTERNS.SLOT.REPLACE_ALL, {
          timetableId,
          slots: dto.slots,
          actor,
        })
        .pipe(timeout(this.defaultTimeoutMs)),
    );
  }
}
