import { Inject, Injectable, Logger, Optional, forwardRef } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { ClientProxy, RpcException } from '@nestjs/microservices';
import { DateTime } from 'luxon';
import { firstValueFrom, timeout } from 'rxjs';
import {
  ActorContext,
  AddSlotPayload,
  BatchGroup,
  calculatePeriodTimes,
  CatalogBatchDetail,
  CatalogTeachersByIdsResponse,
  CreateTimetablePayload,
  DEFAULT_DAY_SETTINGS,
  DaySettingsConfig,
  doIntervalsOverlap,
  ErrorCode,
  GetTimetablePayload,
  ListTimetablesPayload,
  ListTimetablesResponse,
  RemoveSlotPayload,
  ReplaceAllSlotsPayload,
  SERVICES,
  SetTimetableStatusPayload,
  SlotConflictDetail,
  SlotKind,
  SubGroup,
  TimetableResponse,
  TimetableSlotResponse,
  TimetableStatus,
  UpdateSlotPayload,
  UpdateTimetablePayload,
  USER_CATALOG_PATTERNS,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ClockService } from '../clock/clock.service';
import { DaySettingsService } from '../day-settings/day-settings.service';
import {
  CandidateSlot,
  ResolvedSlot,
  TimetableConflictService,
} from './timetable-conflict.service';
import { LectureGenerationService } from '../lecture/lecture-generation.service';
import {
  BatchGroup as PrismaBatchGroup,
  SlotKind as PrismaSlotKind,
  SubGroup as PrismaSubGroup,
  TimetableStatus as PrismaTimetableStatus,
} from '../generated/prisma/client';

@Injectable()
export class TimetableService {
  private readonly logger = new Logger(TimetableService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly clockService: ClockService,
    private readonly conflictService: TimetableConflictService,
    private readonly daySettingsService: DaySettingsService,
    @Inject(SERVICES.USER) private readonly userClient: ClientProxy,
    @Optional() private readonly moduleRef?: ModuleRef,
    @Optional()
    @Inject(forwardRef(() => LectureGenerationService))
    private readonly lectureGenService?: LectureGenerationService,
  ) {}

  private getLectureGenService(): LectureGenerationService | undefined {
    if (this.lectureGenService) return this.lectureGenService;
    if (this.moduleRef) {
      try {
        return this.moduleRef.get(LectureGenerationService, { strict: false });
      } catch {
        return undefined;
      }
    }
    return undefined;
  }

  private getSyncFromDate(effectiveFrom: Date): string {
    const today = this.clockService.todayIst();
    const backdateLimit = DateTime.fromISO(today, {
      zone: this.clockService.timezone,
    })
      .minus({ days: 30 })
      .toFormat('yyyy-MM-dd');
    const ttEffectiveFrom = effectiveFrom.toISOString().slice(0, 10);
    return ttEffectiveFrom > backdateLimit ? ttEffectiveFrom : backdateLimit;
  }

  /**
   * Helper to map a raw Prisma Timetable + slots to TimetableResponse.
   */
  private mapTimetableResponse(
    timetable: any,
    settings?: DaySettingsConfig,
  ): TimetableResponse {
    const activeSettings = settings || DEFAULT_DAY_SETTINGS;
    const lunchAfter = timetable.lunchAfterPeriod ?? 4;

    const slots: TimetableSlotResponse[] = (timetable.slots || [])
      .map((slot: any) => {
        let startTime: string | undefined;
        let endTime: string | undefined;
        try {
          const startTiming = calculatePeriodTimes(slot.periodNumber, activeSettings, lunchAfter);
          const endTiming = calculatePeriodTimes(
            slot.periodNumber + (slot.durationPeriods || 1) - 1,
            activeSettings,
            lunchAfter,
          );
          startTime = startTiming.startTime;
          endTime = endTiming.endTime;
        } catch {
          // Ignore period out of bounds
        }

        return {
          id: slot.id,
          timetableId: slot.timetableId,
          dayOfWeek: slot.dayOfWeek,
          periodNumber: slot.periodNumber,
          durationPeriods: slot.durationPeriods,
          subjectId: slot.subjectId,
          subjectCode: slot.subjectCode,
          subjectName: slot.subjectName,
          teacherId: slot.teacherId,
          teacherName: slot.teacherName,
          room: slot.roomLabel || slot.room || null,
          roomLabel: slot.roomLabel || slot.room || null,
          kind: slot.kind as SlotKind,
          subGroup: (slot.subGroup as SubGroup) || null,
          subGroupKey: slot.subGroupKey,
          sectionPartition: slot.sectionPartition || null,
          sectionCode: slot.sectionCode || null,
          startTime,
          endTime,
          createdAt: slot.createdAt.toISOString(),
          updatedAt: slot.updatedAt.toISOString(),
        };
      })
      .sort((a: TimetableSlotResponse, b: TimetableSlotResponse) => {
        if (a.dayOfWeek !== b.dayOfWeek) return a.dayOfWeek - b.dayOfWeek;
        if (a.periodNumber !== b.periodNumber) return a.periodNumber - b.periodNumber;
        return a.subGroupKey.localeCompare(b.subGroupKey);
      });

    return {
      id: timetable.id,
      batchId: timetable.batchId,
      batchCode: timetable.batchCode,
      batchGroup: timetable.batchGroup,
      batchGroupId: timetable.batchGroupId || undefined,
      batchGroupName: timetable.batchGroupName || undefined,
      name: timetable.name,
      notes: timetable.notes ?? null,
      effectiveFrom: timetable.effectiveFrom.toISOString().slice(0, 10),
      effectiveTo: timetable.effectiveTo
        ? timetable.effectiveTo.toISOString().slice(0, 10)
        : null,
      status: timetable.status as TimetableStatus,
      needsReview: timetable.needsReview ?? false,
      lunchAfterPeriod: lunchAfter,
      slots,
      createdAt: timetable.createdAt.toISOString(),
      updatedAt: timetable.updatedAt.toISOString(),
    };
  }

  /**
   * Validates a batch through user-service catalog RPC.
   */
  private async validateBatch(
    actor: any,
    batchId: string,
  ): Promise<CatalogBatchDetail> {
    try {
      const batch = await firstValueFrom(
        this.userClient
          .send<CatalogBatchDetail>(USER_CATALOG_PATTERNS.BATCHES.GET, {
            actor,
            id: batchId,
          })
          .pipe(timeout(5000)),
      );

      if (!batch) {
        throw new RpcException({
          code: ErrorCode.NOT_FOUND,
          message: `Batch with id '${batchId}' not found`,
        });
      }

      return batch;
    } catch (err: any) {
      if (err instanceof RpcException) throw err;
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Batch lookup failed for id '${batchId}': ${err.message || 'not found'}`,
      });
    }
  }

  /**
   * Validates teachers through user-service catalog RPC.
   */
  private async validateTeachers(
    actor: any,
    teacherIds: string[],
  ): Promise<Map<string, string>> {
    const uniqueIds = Array.from(new Set(teacherIds.filter(Boolean)));
    if (uniqueIds.length === 0) return new Map();

    try {
      const res = await firstValueFrom(
        this.userClient
          .send<CatalogTeachersByIdsResponse>(
            USER_CATALOG_PATTERNS.TEACHERS.BY_IDS,
            { actor, teacherIds: uniqueIds },
          )
          .pipe(timeout(5000)),
      );

      const map = new Map<string, string>();
      for (const t of res?.teachers || []) {
        map.set(t.id, t.name);
      }

      for (const id of uniqueIds) {
        if (!map.has(id)) {
          throw new RpcException({
            code: ErrorCode.NOT_FOUND,
            message: `Teacher with id '${id}' not found or inactive`,
          });
        }
      }

      return map;
    } catch (err: any) {
      if (err instanceof RpcException) throw err;
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Teacher lookup failed: ${err.message || 'not found'}`,
      });
    }
  }

  /**
   * Validates subjects from academic database.
   */
  private async validateSubjects(
    subjectIds: string[],
  ): Promise<Map<string, { code: string; name: string }>> {
    const uniqueIds = Array.from(new Set(subjectIds.filter(Boolean)));
    if (uniqueIds.length === 0) return new Map();

    const subjects = await this.prisma.subject.findMany({
      where: { id: { in: uniqueIds }, active: true },
    });

    const map = new Map<string, { code: string; name: string }>();
    for (const s of subjects) {
      map.set(s.id, { code: s.code, name: s.name });
    }

    for (const id of uniqueIds) {
      if (!map.has(id)) {
        throw new RpcException({
          code: ErrorCode.NOT_FOUND,
          message: `Subject with id '${id}' not found or inactive`,
        });
      }
    }

    return map;
  }

  /**
   * Validates that candidate slots belong to the timetable's batch group subject list.
   * If the timetable has no batchGroupId, subjects are unrestricted.
   */
  private async validateSlotsGroupSubjects(
    timetable: { id: string; batchGroupId?: string | null; batchGroupName?: string | null },
    slotsToCheck: Array<{ periodNumber: number; dayOfWeek: number; subjectId: string; subjectCode?: string }>,
  ): Promise<void> {
    if (!timetable.batchGroupId) {
      return;
    }

    const groupSubjects = await this.prisma.groupSubject.findMany({
      where: { batchGroupId: timetable.batchGroupId },
      select: { subjectId: true },
    });

    const allowedSubjectIds = new Set(groupSubjects.map((gs) => gs.subjectId));

    const violations: Array<{
      periodNumber: number;
      dayOfWeek: number;
      subjectId: string;
      subjectCode?: string;
    }> = [];

    for (const slot of slotsToCheck) {
      if (!allowedSubjectIds.has(slot.subjectId)) {
        violations.push(slot);
      }
    }

    if (violations.length > 0) {
      throw new RpcException({
        code: ErrorCode.SUBJECT_NOT_IN_GROUP,
        message: `Subject '${violations[0].subjectCode || violations[0].subjectId}' is not in the subject list for batch group '${timetable.batchGroupName || 'group'}'`,
        details: {
          batchGroupId: timetable.batchGroupId,
          violations: violations.map((v) => ({
            periodNumber: v.periodNumber,
            dayOfWeek: v.dayOfWeek,
            subjectId: v.subjectId,
            subjectCode: v.subjectCode,
          })),
        },
      });
    }
  }

  /**
   * Resolves slots from a timetable with their clock times for conflict checking.
   */
  private resolveTimetableSlots(
    timetable: any,
    settings: DaySettingsConfig,
  ): ResolvedSlot[] {
    const lunchAfter = timetable.lunchAfterPeriod ?? 4;
    const resolved: ResolvedSlot[] = [];

    for (const slot of timetable.slots || []) {
      const timeInfo = this.conflictService.resolveSlotTimes(
        slot.periodNumber,
        slot.durationPeriods || 1,
        settings,
        lunchAfter,
        slot.kind as SlotKind,
      );

      resolved.push({
        id: slot.id,
        timetableId: timetable.id,
        batchCode: timetable.batchCode,
        batchGroup: timetable.batchGroup,
        dayOfWeek: slot.dayOfWeek,
        periodNumber: slot.periodNumber,
        durationPeriods: slot.durationPeriods || 1,
        subjectId: slot.subjectId,
        subjectCode: slot.subjectCode,
        subjectName: slot.subjectName,
        teacherId: slot.teacherId,
        teacherName: slot.teacherName,
        room: slot.room,
        kind: slot.kind as SlotKind,
        subGroup: (slot.subGroup as SubGroup) || null,
        subGroupKey: slot.subGroupKey,
        timeInfo,
      });
    }

    return resolved;
  }

  // ==========================================
  // TIMETABLE ADMIN METHODS
  // ==========================================

  async create(payload: CreateTimetablePayload): Promise<TimetableResponse> {
    const { actor, batchId, name, effectiveFrom, effectiveTo, lunchAfterPeriod: inputLunch } = payload;
    const settings = await this.daySettingsService.getSettingsConfig();
    const lunchAfterPeriod = inputLunch ?? 4;

    if (lunchAfterPeriod < 1 || lunchAfterPeriod >= settings.lecturesPerDay) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `lunchAfterPeriod must be between 1 and ${settings.lecturesPerDay - 1}`,
      });
    }

    if (effectiveTo && effectiveTo < effectiveFrom) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'effectiveTo cannot be before effectiveFrom',
      });
    }

    // Validate batch
    const batch = await this.validateBatch(actor, batchId);

    const notes = payload.notes ? payload.notes.trim() : null;
    if (notes && notes.length > 500) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'notes cannot exceed 500 characters',
      });
    }

    const batchGroupEnum =
      typeof batch.batchGroup === 'string'
        ? (batch.batchGroup as PrismaBatchGroup)
        : null;

    const batchGroupId =
      (batch as any).batchGroupId ||
      (typeof batch.batchGroup === 'object' && batch.batchGroup
        ? (batch.batchGroup as any).id
        : null) ||
      null;

    const batchGroupName =
      (batch as any).batchGroupName ||
      (typeof batch.batchGroup === 'object' && batch.batchGroup
        ? (batch.batchGroup as any).name
        : null) ||
      null;

    const created = await this.prisma.$transaction(async (tx) => {
      const timetable = await tx.timetable.create({
        data: {
          batchId: batch.id,
          batchCode: batch.code,
          batchGroup: batchGroupEnum,
          batchGroupId,
          batchGroupName,
          name: name.trim(),
          notes,
          effectiveFrom: new Date(`${effectiveFrom}T00:00:00.000Z`),
          effectiveTo: effectiveTo
            ? new Date(`${effectiveTo}T00:00:00.000Z`)
            : null,
          status: PrismaTimetableStatus.DRAFT,
          lunchAfterPeriod,
        },
        include: { slots: true },
      });

      await this.auditService.record(
        {
          actor,
          action: 'TIMETABLE_CREATED',
          entityType: 'TIMETABLE',
          entityId: timetable.id,
          summary: `Created timetable '${timetable.name}' for batch ${timetable.batchCode}`,
          changes: [
            { field: 'batchId', to: timetable.batchId },
            { field: 'batchCode', to: timetable.batchCode },
            { field: 'batchGroup', to: timetable.batchGroup },
            { field: 'name', to: timetable.name },
            { field: 'notes', to: notes },
            { field: 'effectiveFrom', to: effectiveFrom },
            { field: 'effectiveTo', to: effectiveTo || null },
            { field: 'status', to: timetable.status },
            { field: 'lunchAfterPeriod', to: lunchAfterPeriod },
          ],
        },
        tx,
      );

      return timetable;
    });

    return this.mapTimetableResponse(created, settings);
  }

  async update(payload: UpdateTimetablePayload): Promise<TimetableResponse> {
    const { actor, id, name, effectiveFrom, effectiveTo, lunchAfterPeriod, applyFrom, notes } = payload;
    const settings = await this.daySettingsService.getSettingsConfig();

    const existing = await this.prisma.timetable.findUnique({
      where: { id },
      include: { slots: true },
    });

    if (!existing) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Timetable with id '${id}' not found`,
      });
    }

    const newNotes =
      notes !== undefined ? (notes ? notes.trim() : null) : existing.notes;
    if (newNotes && newNotes.length > 500) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'notes cannot exceed 500 characters',
      });
    }

    if (lunchAfterPeriod !== undefined) {
      if (lunchAfterPeriod < 1 || lunchAfterPeriod >= settings.lecturesPerDay) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: `lunchAfterPeriod must be between 1 and ${settings.lecturesPerDay - 1}`,
        });
      }
    }

    const newEffectiveFrom =
      effectiveFrom !== undefined
        ? effectiveFrom
        : existing.effectiveFrom.toISOString().slice(0, 10);
    const newEffectiveTo =
      effectiveTo !== undefined
        ? effectiveTo
        : existing.effectiveTo
        ? existing.effectiveTo.toISOString().slice(0, 10)
        : null;

    if (newEffectiveTo && newEffectiveTo < newEffectiveFrom) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'effectiveTo cannot be before effectiveFrom',
      });
    }

    // If active and dates changed, ensure no date collision with another active timetable for same batch
    if (
      existing.status === PrismaTimetableStatus.ACTIVE &&
      (effectiveFrom !== undefined || effectiveTo !== undefined)
    ) {
      const otherActive = await this.prisma.timetable.findMany({
        where: {
          batchId: existing.batchId,
          status: PrismaTimetableStatus.ACTIVE,
          id: { not: existing.id },
        },
      });

      for (const other of otherActive) {
        if (
          this.conflictService.doDatesOverlap(
            newEffectiveFrom,
            newEffectiveTo,
            other.effectiveFrom,
            other.effectiveTo,
          )
        ) {
          throw new RpcException({
            code: ErrorCode.CONFLICT,
            message: `Updating date range creates overlap with existing active timetable '${other.name}' for batch ${other.batchCode}`,
          });
        }
      }
    }

    // If active and lunchAfterPeriod changed: validate future lecture clashes
    const proposedLectureUpdates: Array<{ id: string; startsAt: Date; endsAt: Date }> = [];
    if (
      existing.status === PrismaTimetableStatus.ACTIVE &&
      lunchAfterPeriod !== undefined &&
      lunchAfterPeriod !== existing.lunchAfterPeriod
    ) {
      const todayStr = this.clockService.todayIst();
      const tomorrowStr = this.clockService
        .nowIst()
        .plus({ days: 1 })
        .toFormat('yyyy-MM-dd');
      const applyFromStr = applyFrom || tomorrowStr;

      if (applyFromStr < todayStr) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: `applyFrom date '${applyFromStr}' cannot be earlier than today (${todayStr})`,
        });
      }

      const applyFromDate = new Date(applyFromStr);
      const futureLectures = await this.prisma.lecture.findMany({
        where: {
          timetableId: existing.id,
          lectureDate: { gte: applyFromDate },
          status: 'SCHEDULED',
        },
      });

      for (const lec of futureLectures) {
        const times = calculatePeriodTimes(lec.periodNumber, settings, lunchAfterPeriod);
        const dateStr = lec.lectureDate.toISOString().slice(0, 10);
        const startsAt = this.clockService.istTimeToUtcInstant(dateStr, times.startTime);
        const endsAt = this.clockService.istTimeToUtcInstant(dateStr, times.endTime);

        proposedLectureUpdates.push({
          id: lec.id,
          startsAt,
          endsAt,
        });

        const otherLectures = await this.prisma.lecture.findMany({
          where: {
            teacherId: lec.teacherId,
            lectureDate: lec.lectureDate,
            timetableId: { not: existing.id },
            status: 'SCHEDULED',
          },
        });

        for (const other of otherLectures) {
          const otherStartMin = this.clockService.timeToMinutes(
            this.clockService.toIst(other.startsAt).toFormat('HH:mm'),
          );
          const otherEndMin = this.clockService.timeToMinutes(
            this.clockService.toIst(other.endsAt).toFormat('HH:mm'),
          );
          if (doIntervalsOverlap(times.startMinutes, times.endMinutes, otherStartMin, otherEndMin)) {
            const otherTimes = `${this.clockService.toIst(other.startsAt).toFormat('HH:mm')}-${this.clockService.toIst(other.endsAt).toFormat('HH:mm')}`;
            throw new RpcException({
              code: ErrorCode.CONFLICT,
              message: `Changing lunch position causes teacher clash for ${lec.teacherName} on ${dateStr}`,
              details: {
                lectureId: lec.id,
                periodNumber: lec.periodNumber,
                times: `${times.startTime}-${times.endTime}`,
                conflictingLectureId: other.id,
                conflictingTimes: otherTimes,
              },
            });
          }
        }
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      for (const p of proposedLectureUpdates) {
        await tx.lecture.update({
          where: { id: p.id },
          data: { startsAt: p.startsAt, endsAt: p.endsAt },
        });
      }

      const timetable = await tx.timetable.update({
        where: { id },
        data: {
          name: name !== undefined ? name.trim() : undefined,
          effectiveFrom:
            effectiveFrom !== undefined
              ? new Date(`${effectiveFrom}T00:00:00.000Z`)
              : undefined,
          effectiveTo:
            effectiveTo !== undefined
              ? effectiveTo
                ? new Date(`${effectiveTo}T00:00:00.000Z`)
                : null
              : undefined,
          lunchAfterPeriod: lunchAfterPeriod !== undefined ? lunchAfterPeriod : undefined,
          notes: notes !== undefined ? newNotes : undefined,
        },
        include: { slots: true },
      });

      const changes: any[] = [];
      if (name !== undefined) changes.push({ field: 'name', from: existing.name, to: timetable.name });
      if (notes !== undefined) changes.push({ field: 'notes', from: existing.notes, to: newNotes });
      if (effectiveFrom !== undefined)
        changes.push({
          field: 'effectiveFrom',
          from: existing.effectiveFrom.toISOString().slice(0, 10),
          to: newEffectiveFrom,
        });
      if (effectiveTo !== undefined)
        changes.push({
          field: 'effectiveTo',
          from: existing.effectiveTo ? existing.effectiveTo.toISOString().slice(0, 10) : null,
          to: newEffectiveTo,
        });
      if (lunchAfterPeriod !== undefined)
        changes.push({
          field: 'lunchAfterPeriod',
          from: existing.lunchAfterPeriod,
          to: timetable.lunchAfterPeriod,
        });

      await this.auditService.record(
        {
          actor,
          action: 'TIMETABLE_UPDATED',
          entityType: 'TIMETABLE',
          entityId: timetable.id,
          summary: `Updated timetable '${timetable.name}' for batch ${timetable.batchCode}`,
          changes,
        },
        tx,
      );

      return timetable;
    });

    return this.mapTimetableResponse(updated);
  }

  async get(payload: GetTimetablePayload): Promise<TimetableResponse> {
    const timetable = await this.prisma.timetable.findUnique({
      where: { id: payload.id },
      include: { slots: true },
    });

    if (!timetable) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Timetable with id '${payload.id}' not found`,
      });
    }

    return this.mapTimetableResponse(timetable);
  }

  async list(payload: ListTimetablesPayload): Promise<ListTimetablesResponse> {
    const page = payload.page || 1;
    const pageSize = payload.pageSize || 20;
    const skip = (page - 1) * pageSize;

    const where: any = {};
    if (payload.batchId) where.batchId = payload.batchId;
    if (payload.status) where.status = payload.status as PrismaTimetableStatus;
    if (payload.needsReview !== undefined) where.needsReview = payload.needsReview;

    if (payload.date) {
      const targetDate = new Date(`${payload.date}T00:00:00.000Z`);
      where.effectiveFrom = { lte: targetDate };
      where.OR = [{ effectiveTo: null }, { effectiveTo: { gte: targetDate } }];
    }

    const [timetables, total] = await Promise.all([
      this.prisma.timetable.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }],
        include: { slots: true },
      }),
      this.prisma.timetable.count({ where }),
    ]);

    const settings = await this.daySettingsService.getSettingsConfig();
    const items = timetables.map((t) => this.mapTimetableResponse(t, settings));

    return {
      items,
      total,
      page,
      pageSize,
    };
  }

  async listNeedingReview(actor: ActorContext): Promise<ListTimetablesResponse> {
    const activeTimetables = await this.prisma.timetable.findMany({
      where: { status: PrismaTimetableStatus.ACTIVE },
      include: { slots: true },
    });

    for (const tt of activeTimetables) {
      if (tt.batchId && tt.batchGroupId) {
        try {
          const rows = await this.prisma.$queryRaw<Array<{ batchGroupId: string }>>`
            SELECT "batchGroupId" FROM users.batches WHERE id = ${tt.batchId}::uuid LIMIT 1
          `;
          if (rows && rows.length > 0 && rows[0].batchGroupId && rows[0].batchGroupId !== tt.batchGroupId) {
            if (!tt.needsReview) {
              await this.prisma.timetable.update({
                where: { id: tt.id },
                data: { needsReview: true },
              });
              tt.needsReview = true;
            }
          }
        } catch (e) {
          // ignore
        }
      }
    }

    const reviewTimetables = await this.prisma.timetable.findMany({
      where: { needsReview: true },
      include: { slots: true },
      orderBy: { updatedAt: 'desc' },
    });

    const settings = await this.daySettingsService.getSettingsConfig();
    const items = reviewTimetables.map((t) => this.mapTimetableResponse(t, settings));

    return {
      items,
      total: items.length,
      page: 1,
      pageSize: items.length || 10,
    };
  }

  async setStatus(payload: SetTimetableStatusPayload): Promise<TimetableResponse> {
    const { actor, id, status } = payload;
    const settings = await this.daySettingsService.getSettingsConfig();

    const existing = await this.prisma.timetable.findUnique({
      where: { id },
      include: { slots: true },
    });

    if (!existing) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Timetable with id '${id}' not found`,
      });
    }

    if (existing.status === status) {
      return this.mapTimetableResponse(existing, settings);
    }

    // Activation validation: DRAFT -> ACTIVE
    if (status === TimetableStatus.ACTIVE) {
      if (!existing.slots || existing.slots.length === 0) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'Cannot activate a timetable with no slots',
        });
      }

      // Validate all slots belong to batch group subject list
      await this.validateSlotsGroupSubjects(
        existing,
        existing.slots.map((s) => ({
          periodNumber: s.periodNumber,
          dayOfWeek: s.dayOfWeek,
          subjectId: s.subjectId,
          subjectCode: s.subjectCode,
        })),
      );

      // Teacher conflict check across ALL other active timetables with overlapping dates
      // (Excludes other active timetables of the same batch because they will be demoted to DRAFT)
      const allOtherActive = await this.prisma.timetable.findMany({
        where: {
          status: PrismaTimetableStatus.ACTIVE,
          id: { not: existing.id },
          batchId: { not: existing.batchId },
        },
        include: { slots: true },
      });

      const overlappingActive = allOtherActive.filter((other) =>
        this.conflictService.doDatesOverlap(
          existing.effectiveFrom,
          existing.effectiveTo,
          other.effectiveFrom,
          other.effectiveTo,
        ),
      );

      const currentResolvedSlots = this.resolveTimetableSlots(
        existing,
        settings,
      );

      const otherResolvedSlots: ResolvedSlot[] = [];
      for (const other of overlappingActive) {
        const slots = this.resolveTimetableSlots(other, settings);
        otherResolvedSlots.push(...slots);
      }

      const conflicts = this.conflictService.checkTeacherClockConflicts(
        currentResolvedSlots,
        otherResolvedSlots,
      );

      if (conflicts.length > 0) {
        throw new RpcException({
          code: ErrorCode.CONFLICT,
          message: 'Cannot activate timetable due to schedule conflicts',
          details: { conflicts },
        });
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      // If activating, automatically demote any other ACTIVE timetable for this batch to DRAFT
      if (status === TimetableStatus.ACTIVE) {
        const demoted = await tx.timetable.findMany({
          where: {
            batchId: existing.batchId,
            status: PrismaTimetableStatus.ACTIVE,
            id: { not: existing.id },
          },
        });

        if (demoted.length > 0) {
          await tx.timetable.updateMany({
            where: {
              batchId: existing.batchId,
              status: PrismaTimetableStatus.ACTIVE,
              id: { not: existing.id },
            },
            data: { status: PrismaTimetableStatus.DRAFT },
          });

          for (const d of demoted) {
            await this.auditService.record(
              {
                actor,
                action: 'TIMETABLE_STATUS_CHANGED',
                entityType: 'TIMETABLE',
                entityId: d.id,
                summary: `Demoted timetable '${d.name}' to DRAFT due to activation of '${existing.name}'`,
                changes: [{ field: 'status', from: 'ACTIVE', to: 'DRAFT' }],
              },
              tx,
            );
          }
        }
      }

      const timetable = await tx.timetable.update({
        where: { id },
        data: { status: status as PrismaTimetableStatus },
        include: { slots: true },
      });

      await this.auditService.record(
        {
          actor,
          action: 'TIMETABLE_STATUS_CHANGED',
          entityType: 'TIMETABLE',
          entityId: timetable.id,
          summary: `Changed status of timetable '${timetable.name}' from ${existing.status} to ${status}`,
          changes: [
            { field: 'status', from: existing.status, to: timetable.status },
          ],
        },
        tx,
      );

      return timetable;
    });

    const genService = this.getLectureGenService();
    if (status === TimetableStatus.ACTIVE && genService) {
      try {
        await genService.applyTimetableFrom({
          actor,
          timetableId: updated.id,
          fromDate: this.getSyncFromDate(updated.effectiveFrom),
        });
      } catch (err: any) {
        this.logger.warn(`Lecture synchronization on activation warned: ${err.message}`);
      }
    }

    return this.mapTimetableResponse(updated);
  }

  async deleteTimetable(payload: {
    id: string;
    actor: ActorContext;
  }): Promise<{ success: boolean; message: string }> {
    const { id, actor } = payload;

    const existing = await this.prisma.timetable.findUnique({
      where: { id },
      include: { slots: true },
    });

    if (!existing) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Timetable with id '${id}' not found`,
      });
    }

    if (existing.status === PrismaTimetableStatus.ACTIVE) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Active timetables cannot be deleted. Please set to DRAFT or ARCHIVED first.',
      });
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.timetable.delete({
        where: { id },
      });

      await this.auditService.record(
        {
          actor,
          action: 'TIMETABLE_DELETED',
          entityType: 'TIMETABLE',
          entityId: id,
          summary: `Deleted timetable '${existing.name}' (${existing.status}) with ${existing.slots.length} slots for batch ${existing.batchCode}`,
          changes: [
            { field: 'id', from: id, to: null },
            { field: 'status', from: existing.status, to: null },
          ],
        },
        tx,
      );
    });

    return { success: true, message: 'Timetable deleted successfully' };
  }

  // ==========================================
  // SLOT ADMIN METHODS
  // ==========================================

  async addSlot(payload: AddSlotPayload): Promise<TimetableSlotResponse> {
    const {
      actor,
      timetableId,
      dayOfWeek,
      periodNumber,
      durationPeriods = payload.kind === SlotKind.LAB ? 2 : 1,
      subjectId,
      teacherId,
      room,
      roomLabel,
      kind,
      subGroup,
    } = payload;

    const rawRoom = (roomLabel !== undefined ? roomLabel : room)?.trim() || null;
    if (rawRoom && rawRoom.length > 20) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'roomLabel cannot exceed 20 characters',
      });
    }

    const timetable = await this.prisma.timetable.findUnique({
      where: { id: timetableId },
      include: { slots: true },
    });

    if (!timetable) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Timetable with id '${timetableId}' not found`,
      });
    }

    // Validate kind, subGroup and section rules
    const {
      subGroup: cleanSubGroup,
      sectionPartition: cleanSectionPartition,
      sectionCode: cleanSectionCode,
      subGroupKey,
    } = this.conflictService.validateSectionAndSubGroup(
      kind,
      subGroup,
      payload.sectionPartition,
      payload.sectionCode,
    );

    // Validate period numbers and lunch constraint
    const settings = await this.daySettingsService.getSettingsConfig();
    const lunchAfter = timetable.lunchAfterPeriod ?? 4;
    const timeInfo = this.conflictService.resolveSlotTimes(
      periodNumber,
      durationPeriods,
      settings,
      lunchAfter,
      kind,
    );

    // Validate subject and teacher
    const [subjectMap, teacherMap] = await Promise.all([
      this.validateSubjects([subjectId]),
      this.validateTeachers(actor, [teacherId]),
    ]);

    const subject = subjectMap.get(subjectId)!;
    const teacherName = teacherMap.get(teacherId)!;

    // Validate subject belongs to batch group subject list
    await this.validateSlotsGroupSubjects(timetable, [
      {
        periodNumber,
        dayOfWeek,
        subjectId,
        subjectCode: subject.code,
      },
    ]);

    const candidateSlot: CandidateSlot = {
      dayOfWeek,
      periodNumber,
      durationPeriods,
      subjectId,
      subjectCode: subject.code,
      subjectName: subject.name,
      teacherId,
      teacherName,
      room: rawRoom,
      roomLabel: rawRoom,
      kind,
      subGroup: cleanSubGroup,
      subGroupKey,
      sectionPartition: cleanSectionPartition,
      sectionCode: cleanSectionCode,
    };

    // Check intra-batch collisions against existing slots in this timetable
    const existingCandidateSlots: CandidateSlot[] = timetable.slots.map((s) => ({
      id: s.id,
      dayOfWeek: s.dayOfWeek,
      periodNumber: s.periodNumber,
      durationPeriods: s.durationPeriods,
      subjectId: s.subjectId,
      subjectCode: s.subjectCode,
      subjectName: s.subjectName,
      teacherId: s.teacherId,
      teacherName: s.teacherName,
      room: s.room,
      kind: s.kind as SlotKind,
      subGroup: (s.subGroup as SubGroup) || null,
      subGroupKey: s.subGroupKey,
      sectionPartition: s.sectionPartition || null,
      sectionCode: s.sectionCode || null,
    }));

    const intraConflicts = this.conflictService.checkIntraTimetableBatchCollisions(
      [candidateSlot, ...existingCandidateSlots],
    );
    if (intraConflicts.length > 0) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message: 'Batch slot collision detected',
        details: { conflicts: intraConflicts },
      });
    }

    // Check teacher clock conflicts against other timetables (ACTIVE & DRAFT) and within this timetable
    const currentResolvedSlots = this.resolveTimetableSlots(
      timetable,
      settings,
    );

    const targetResolvedSlot: ResolvedSlot = {
      ...candidateSlot,
      timetableId: timetable.id,
      batchCode: timetable.batchCode,
      batchGroup: timetable.batchGroup as BatchGroup,
      timeInfo,
    };

    // 1. Check teacher conflict within this timetable
    const intraTeacherConflicts =
      this.conflictService.checkTeacherClockConflicts(
        [targetResolvedSlot],
        currentResolvedSlots,
      );
    if (intraTeacherConflicts.length > 0) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message: 'Teacher schedule conflict detected within timetable',
        details: { conflicts: intraTeacherConflicts },
      });
    }

    // 2. Check teacher conflicts against other ACTIVE timetables with overlapping dates
    const otherTimetables = await this.prisma.timetable.findMany({
      where: {
        id: { not: timetable.id },
        status: PrismaTimetableStatus.ACTIVE,
      },
      include: { slots: true },
    });

    const overlappingOther = otherTimetables.filter((other) =>
      this.conflictService.doDatesOverlap(
        timetable.effectiveFrom,
        timetable.effectiveTo,
        other.effectiveFrom,
        other.effectiveTo,
      ),
    );

    const otherResolvedSlots: ResolvedSlot[] = [];
    for (const other of overlappingOther) {
      const slots = this.resolveTimetableSlots(other, settings);
      otherResolvedSlots.push(...slots);
    }

    const interTeacherConflicts =
      this.conflictService.checkTeacherClockConflicts(
        [targetResolvedSlot],
        otherResolvedSlots,
      );
    if (interTeacherConflicts.length > 0) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message: 'Teacher schedule conflict detected across timetables',
        details: { conflicts: interTeacherConflicts },
      });
    }

    // Persist new slot and audit
    const created = await this.prisma.$transaction(async (tx) => {
      const slot = await tx.timetableSlot.create({
        data: {
          timetableId: timetable.id,
          dayOfWeek,
          periodNumber,
          durationPeriods,
          subjectId,
          subjectCode: subject.code,
          subjectName: subject.name,
          teacherId,
          teacherName,
          room: rawRoom,
          roomLabel: rawRoom,
          kind: kind as PrismaSlotKind,
          subGroup: cleanSubGroup ? (cleanSubGroup as PrismaSubGroup) : null,
          subGroupKey,
          sectionPartition: cleanSectionPartition,
          sectionCode: cleanSectionCode,
        },
      });

      await this.auditService.record(
        {
          actor,
          action: 'SLOT_ADDED',
          entityType: 'TIMETABLE_SLOT',
          entityId: slot.id,
          summary: `Added ${slot.kind} slot P${slot.periodNumber} (${slot.subGroupKey}) to timetable ${timetable.name}`,
          changes: [
            { field: 'timetableId', to: timetable.id },
            { field: 'dayOfWeek', to: slot.dayOfWeek },
            { field: 'periodNumber', to: slot.periodNumber },
            { field: 'durationPeriods', to: slot.durationPeriods },
            { field: 'subjectCode', to: slot.subjectCode },
            { field: 'teacherName', to: slot.teacherName },
            { field: 'kind', to: slot.kind },
            { field: 'subGroupKey', to: slot.subGroupKey },
          ],
        },
        tx,
      );

      return slot;
    });

    const genService = this.getLectureGenService();
    if (timetable.status === PrismaTimetableStatus.ACTIVE && genService) {
      try {
        await genService.applyTimetableFrom({
          actor,
          timetableId: timetable.id,
          fromDate: this.getSyncFromDate(timetable.effectiveFrom),
        });
      } catch (err: any) {
        this.logger.warn(`Lecture synchronization on addSlot warned: ${err.message}`);
      }
    }

    return {
      id: created.id,
      timetableId: created.timetableId,
      dayOfWeek: created.dayOfWeek,
      periodNumber: created.periodNumber,
      durationPeriods: created.durationPeriods,
      subjectId: created.subjectId,
      subjectCode: created.subjectCode,
      subjectName: created.subjectName,
      teacherId: created.teacherId,
      teacherName: created.teacherName,
      room: created.room,
      kind: created.kind as SlotKind,
      subGroup: (created.subGroup as SubGroup) || null,
      subGroupKey: created.subGroupKey,
      sectionPartition: created.sectionPartition || null,
      sectionCode: created.sectionCode || null,
      startTime: timeInfo.startTime,
      endTime: timeInfo.endTime,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
    };
  }

  async updateSlot(payload: UpdateSlotPayload): Promise<TimetableSlotResponse> {
    const { actor, id } = payload;

    const existingSlot = await this.prisma.timetableSlot.findUnique({
      where: { id },
      include: {
        timetable: {
          include: { slots: true },
        },
      },
    });

    if (!existingSlot) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Timetable slot with id '${id}' not found`,
      });
    }

    const timetable = existingSlot.timetable;
    const kind = payload.kind || (existingSlot.kind as SlotKind);
    const subGroup =
      payload.subGroup !== undefined
        ? payload.subGroup
        : ((existingSlot.subGroup as SubGroup) || null);
    const dayOfWeek = payload.dayOfWeek || existingSlot.dayOfWeek;
    const periodNumber = payload.periodNumber || existingSlot.periodNumber;
    const durationPeriods =
      payload.durationPeriods || existingSlot.durationPeriods;
    const subjectId = payload.subjectId || existingSlot.subjectId;
    const teacherId = payload.teacherId || existingSlot.teacherId;
    const rawRoom =
      payload.roomLabel !== undefined
        ? payload.roomLabel ? payload.roomLabel.trim() : null
        : payload.room !== undefined
        ? payload.room ? payload.room.trim() : null
        : existingSlot.roomLabel || existingSlot.room;
    if (rawRoom && rawRoom.length > 20) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'roomLabel cannot exceed 20 characters',
      });
    }
    const sectionPartition =
      payload.sectionPartition !== undefined
        ? payload.sectionPartition
        : existingSlot.sectionPartition;
    const sectionCode =
      payload.sectionCode !== undefined
        ? payload.sectionCode
        : existingSlot.sectionCode;

    // Validate kind, subGroup and section rules
    const {
      subGroup: cleanSubGroup,
      sectionPartition: cleanSectionPartition,
      sectionCode: cleanSectionCode,
      subGroupKey,
    } = this.conflictService.validateSectionAndSubGroup(
      kind,
      subGroup,
      sectionPartition,
      sectionCode,
    );

    // Validate period numbers and lunch constraint
    const settings = await this.daySettingsService.getSettingsConfig();
    const lunchAfter = timetable.lunchAfterPeriod ?? 4;
    const timeInfo = this.conflictService.resolveSlotTimes(
      periodNumber,
      durationPeriods,
      settings,
      lunchAfter,
      kind,
    );

    // Validate subject and teacher if changed
    let subjectCode = existingSlot.subjectCode;
    let subjectName = existingSlot.subjectName;
    if (payload.subjectId && payload.subjectId !== existingSlot.subjectId) {
      const subjectMap = await this.validateSubjects([subjectId]);
      const s = subjectMap.get(subjectId)!;
      subjectCode = s.code;
      subjectName = s.name;
    }

    let teacherName = existingSlot.teacherName;
    if (payload.teacherId && payload.teacherId !== existingSlot.teacherId) {
      const teacherMap = await this.validateTeachers(actor, [teacherId]);
      teacherName = teacherMap.get(teacherId)!;
    }

    // Validate subject belongs to batch group subject list
    await this.validateSlotsGroupSubjects(timetable, [
      {
        periodNumber,
        dayOfWeek,
        subjectId,
        subjectCode,
      },
    ]);

    const candidateSlot: CandidateSlot = {
      id: existingSlot.id,
      dayOfWeek,
      periodNumber,
      durationPeriods,
      subjectId,
      subjectCode,
      subjectName,
      teacherId,
      teacherName,
      room: rawRoom,
      roomLabel: rawRoom,
      kind,
      subGroup: cleanSubGroup,
      subGroupKey,
      sectionPartition: cleanSectionPartition,
      sectionCode: cleanSectionCode,
    };

    // Check intra-batch collisions against other slots in this timetable
    const otherSlotsInTimetable: CandidateSlot[] = timetable.slots
      .filter((s) => s.id !== existingSlot.id)
      .map((s) => ({
        id: s.id,
        dayOfWeek: s.dayOfWeek,
        periodNumber: s.periodNumber,
        durationPeriods: s.durationPeriods,
        subjectId: s.subjectId,
        subjectCode: s.subjectCode,
        subjectName: s.subjectName,
        teacherId: s.teacherId,
        teacherName: s.teacherName,
        room: s.room,
        kind: s.kind as SlotKind,
        subGroup: (s.subGroup as SubGroup) || null,
        subGroupKey: s.subGroupKey,
        sectionPartition: s.sectionPartition || null,
        sectionCode: s.sectionCode || null,
      }));

    const intraConflicts = this.conflictService.checkIntraTimetableBatchCollisions(
      [candidateSlot, ...otherSlotsInTimetable],
    );
    if (intraConflicts.length > 0) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message: 'Batch slot collision detected',
        details: { conflicts: intraConflicts },
      });
    }

    // Check teacher clock conflicts
    const otherResolvedInTimetable: ResolvedSlot[] = otherSlotsInTimetable.map(
      (s) => ({
        ...s,
        timetableId: timetable.id,
        batchCode: timetable.batchCode,
        batchGroup: timetable.batchGroup as BatchGroup,
        timeInfo: this.conflictService.resolveSlotTimes(
          s.periodNumber,
          s.durationPeriods,
          settings,
          lunchAfter,
          s.kind as SlotKind,
        ),
      }),
    );

    const targetResolvedSlot: ResolvedSlot = {
      ...candidateSlot,
      timetableId: timetable.id,
      batchCode: timetable.batchCode,
      batchGroup: timetable.batchGroup as BatchGroup,
      timeInfo,
    };

    const intraTeacherConflicts =
      this.conflictService.checkTeacherClockConflicts(
        [targetResolvedSlot],
        otherResolvedInTimetable,
      );
    if (intraTeacherConflicts.length > 0) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message: 'Teacher schedule conflict detected within timetable',
        details: { conflicts: intraTeacherConflicts },
      });
    }

    // External teacher conflicts (only ACTIVE timetables)
    const otherTimetables = await this.prisma.timetable.findMany({
      where: {
        id: { not: timetable.id },
        status: PrismaTimetableStatus.ACTIVE,
      },
      include: { slots: true },
    });

    const overlappingOther = otherTimetables.filter((other) =>
      this.conflictService.doDatesOverlap(
        timetable.effectiveFrom,
        timetable.effectiveTo,
        other.effectiveFrom,
        other.effectiveTo,
      ),
    );

    const otherResolvedSlots: ResolvedSlot[] = [];
    for (const other of overlappingOther) {
      const slots = this.resolveTimetableSlots(other, settings);
      otherResolvedSlots.push(...slots);
    }

    const interTeacherConflicts =
      this.conflictService.checkTeacherClockConflicts(
        [targetResolvedSlot],
        otherResolvedSlots,
      );
    if (interTeacherConflicts.length > 0) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message: 'Teacher schedule conflict detected across timetables',
        details: { conflicts: interTeacherConflicts },
      });
    }

    // Persist update and audit
    const updated = await this.prisma.$transaction(async (tx) => {
      const slot = await tx.timetableSlot.update({
        where: { id },
        data: {
          dayOfWeek,
          periodNumber,
          durationPeriods,
          subjectId,
          subjectCode,
          subjectName,
          teacherId,
          teacherName,
          room: rawRoom,
          roomLabel: rawRoom,
          kind: kind as PrismaSlotKind,
          subGroup: cleanSubGroup ? (cleanSubGroup as PrismaSubGroup) : null,
          subGroupKey,
          sectionPartition: cleanSectionPartition,
          sectionCode: cleanSectionCode,
        },
      });

      await this.auditService.record(
        {
          actor,
          action: 'SLOT_UPDATED',
          entityType: 'TIMETABLE_SLOT',
          entityId: slot.id,
          summary: `Updated slot ${slot.id} in timetable ${timetable.name}`,
          changes: [
            { field: 'dayOfWeek', from: existingSlot.dayOfWeek, to: slot.dayOfWeek },
            { field: 'periodNumber', from: existingSlot.periodNumber, to: slot.periodNumber },
            { field: 'durationPeriods', from: existingSlot.durationPeriods, to: slot.durationPeriods },
            { field: 'subjectCode', from: existingSlot.subjectCode, to: slot.subjectCode },
            { field: 'teacherName', from: existingSlot.teacherName, to: slot.teacherName },
            { field: 'kind', from: existingSlot.kind, to: slot.kind },
            { field: 'subGroupKey', from: existingSlot.subGroupKey, to: slot.subGroupKey },
          ],
        },
        tx,
      );

      return slot;
    });

    const genService = this.getLectureGenService();
    if (timetable.status === PrismaTimetableStatus.ACTIVE && genService) {
      try {
        await genService.applyTimetableFrom({
          actor,
          timetableId: timetable.id,
          fromDate: this.getSyncFromDate(timetable.effectiveFrom),
        });
      } catch (err: any) {
        this.logger.warn(`Lecture synchronization on updateSlot warned: ${err.message}`);
      }
    }

    return {
      id: updated.id,
      timetableId: updated.timetableId,
      dayOfWeek: updated.dayOfWeek,
      periodNumber: updated.periodNumber,
      durationPeriods: updated.durationPeriods,
      subjectId: updated.subjectId,
      subjectCode: updated.subjectCode,
      subjectName: updated.subjectName,
      teacherId: updated.teacherId,
      teacherName: updated.teacherName,
      room: updated.room,
      kind: updated.kind as SlotKind,
      subGroup: (updated.subGroup as SubGroup) || null,
      subGroupKey: updated.subGroupKey,
      sectionPartition: updated.sectionPartition || null,
      sectionCode: updated.sectionCode || null,
      startTime: timeInfo.startTime,
      endTime: timeInfo.endTime,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  async removeSlot(payload: RemoveSlotPayload): Promise<{ success: boolean }> {
    const { actor, id } = payload;

    const existingSlot = await this.prisma.timetableSlot.findUnique({
      where: { id },
      include: { timetable: true },
    });

    if (!existingSlot) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Timetable slot with id '${id}' not found`,
      });
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.timetableSlot.delete({ where: { id } });

      await this.auditService.record(
        {
          actor,
          action: 'SLOT_REMOVED',
          entityType: 'TIMETABLE_SLOT',
          entityId: id,
          summary: `Removed slot ${existingSlot.periodNumber} (${existingSlot.subGroupKey}) from timetable ${existingSlot.timetable.name}`,
          changes: [
            { field: 'id', from: id, to: null },
            { field: 'timetableId', from: existingSlot.timetableId, to: null },
          ],
        },
        tx,
      );
    });

    const genService = this.getLectureGenService();
    if (existingSlot.timetable.status === PrismaTimetableStatus.ACTIVE && genService) {
      try {
        await genService.applyTimetableFrom({
          actor,
          timetableId: existingSlot.timetable.id,
          fromDate: this.getSyncFromDate(existingSlot.timetable.effectiveFrom),
        });
      } catch (err: any) {
        this.logger.warn(`Lecture synchronization on removeSlot warned: ${err.message}`);
      }
    }

    return { success: true };
  }

  async replaceAllSlots(
    payload: ReplaceAllSlotsPayload,
  ): Promise<TimetableResponse> {
    const { actor, timetableId, slots: slotInputs } = payload;

    const timetable = await this.prisma.timetable.findUnique({
      where: { id: timetableId },
      include: { slots: true },
    });

    if (!timetable) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Timetable with id '${timetableId}' not found`,
      });
    }

    const settings = await this.daySettingsService.getSettingsConfig();
    const lunchAfter = timetable.lunchAfterPeriod ?? 4;

    // Batch validate all subjects and teachers
    const subjectIds = slotInputs.map((s) => s.subjectId);
    const teacherIds = slotInputs.map((s) => s.teacherId);

    const [subjectMap, teacherMap] = await Promise.all([
      this.validateSubjects(subjectIds),
      this.validateTeachers(actor, teacherIds),
    ]);

    // Validate all subjects belong to batch group subject list
    await this.validateSlotsGroupSubjects(
      timetable,
      slotInputs.map((s) => ({
        periodNumber: s.periodNumber,
        dayOfWeek: s.dayOfWeek,
        subjectId: s.subjectId,
        subjectCode: subjectMap.get(s.subjectId)?.code,
      })),
    );

    // Build candidate slots and resolved slots
    const candidateSlots: CandidateSlot[] = [];
    const targetResolvedSlots: ResolvedSlot[] = [];

    for (const input of slotInputs) {
      const {
        subGroup: cleanSubGroup,
        sectionPartition: cleanSectionPartition,
        sectionCode: cleanSectionCode,
        subGroupKey,
      } = this.conflictService.validateSectionAndSubGroup(
        input.kind,
        input.subGroup,
        input.sectionPartition,
        input.sectionCode,
      );

      const durationPeriods =
        input.durationPeriods || (input.kind === SlotKind.LAB ? 2 : 1);

      const timeInfo = this.conflictService.resolveSlotTimes(
        input.periodNumber,
        durationPeriods,
        settings,
        lunchAfter,
        input.kind,
      );

      const subject = subjectMap.get(input.subjectId)!;
      const teacherName = teacherMap.get(input.teacherId)!;

      const rawRoom = (input.roomLabel !== undefined ? input.roomLabel : input.room)?.trim() || null;
      if (rawRoom && rawRoom.length > 20) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'roomLabel cannot exceed 20 characters',
        });
      }

      const cSlot: CandidateSlot = {
        dayOfWeek: input.dayOfWeek,
        periodNumber: input.periodNumber,
        durationPeriods,
        subjectId: input.subjectId,
        subjectCode: subject.code,
        subjectName: subject.name,
        teacherId: input.teacherId,
        teacherName,
        room: rawRoom,
        roomLabel: rawRoom,
        kind: input.kind,
        subGroup: cleanSubGroup,
        subGroupKey,
        sectionPartition: cleanSectionPartition,
        sectionCode: cleanSectionCode,
      };

      candidateSlots.push(cSlot);
      targetResolvedSlots.push({
        ...cSlot,
        timetableId: timetable.id,
        batchCode: timetable.batchCode,
        batchGroup: timetable.batchGroup as BatchGroup,
        timeInfo,
      });
    }

    // 1. Intra-batch collision check
    const intraConflicts =
      this.conflictService.checkIntraTimetableBatchCollisions(candidateSlots);
    if (intraConflicts.length > 0) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message: 'Batch slot collision detected',
        details: { conflicts: intraConflicts },
      });
    }

    // 2. Intra-timetable teacher collision check
    const intraTeacherConflicts =
      this.conflictService.checkTeacherClockConflicts(
        targetResolvedSlots,
        targetResolvedSlots,
      );
    if (intraTeacherConflicts.length > 0) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message: 'Teacher schedule conflict detected within candidate slots',
        details: { conflicts: intraTeacherConflicts },
      });
    }

    // 3. Inter-timetable teacher collision check (only ACTIVE timetables)
    const otherTimetables = await this.prisma.timetable.findMany({
      where: {
        id: { not: timetable.id },
        status: PrismaTimetableStatus.ACTIVE,
      },
      include: { slots: true },
    });

    const overlappingOther = otherTimetables.filter((other) =>
      this.conflictService.doDatesOverlap(
        timetable.effectiveFrom,
        timetable.effectiveTo,
        other.effectiveFrom,
        other.effectiveTo,
      ),
    );

    const otherResolvedSlots: ResolvedSlot[] = [];
    for (const other of overlappingOther) {
      const slots = this.resolveTimetableSlots(other, settings);
      otherResolvedSlots.push(...slots);
    }

    const interTeacherConflicts =
      this.conflictService.checkTeacherClockConflicts(
        targetResolvedSlots,
        otherResolvedSlots,
      );
    if (interTeacherConflicts.length > 0) {
      throw new RpcException({
        code: ErrorCode.CONFLICT,
        message: 'Teacher schedule conflict detected across timetables',
        details: { conflicts: interTeacherConflicts },
      });
    }

    // Atomically replace all slots
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.timetableSlot.deleteMany({
        where: { timetableId },
      });

      if (candidateSlots.length > 0) {
        await tx.timetableSlot.createMany({
          data: candidateSlots.map((s) => ({
            timetableId,
            dayOfWeek: s.dayOfWeek,
            periodNumber: s.periodNumber,
            durationPeriods: s.durationPeriods,
            subjectId: s.subjectId,
            subjectCode: s.subjectCode,
            subjectName: s.subjectName,
            teacherId: s.teacherId,
            teacherName: s.teacherName,
            room: s.room,
            roomLabel: s.roomLabel || s.room || null,
            kind: s.kind as PrismaSlotKind,
            subGroup: s.subGroup ? (s.subGroup as PrismaSubGroup) : null,
            subGroupKey: s.subGroupKey,
            sectionPartition: s.sectionPartition || null,
            sectionCode: s.sectionCode || null,
          })),
        });
      }

      const refreshed = await tx.timetable.findUnique({
        where: { id: timetableId },
        include: { slots: true },
      });

      await this.auditService.record(
        {
          actor,
          action: 'SLOTS_REPLACED',
          entityType: 'TIMETABLE',
          entityId: timetableId,
          summary: `Replaced all slots in timetable '${timetable.name}' (${candidateSlots.length} slots)`,
          changes: [
            {
              field: 'slotCount',
              from: timetable.slots.length,
              to: candidateSlots.length,
            },
          ],
        },
        tx,
      );

      return refreshed;
    });

    const genService = this.getLectureGenService();
    if (timetable.status === PrismaTimetableStatus.ACTIVE && genService) {
      try {
        await genService.applyTimetableFrom({
          actor,
          timetableId: timetable.id,
          fromDate: this.getSyncFromDate(timetable.effectiveFrom),
        });
      } catch (err: any) {
        this.logger.warn(`Lecture synchronization on replaceAllSlots warned: ${err.message}`);
      }
    }

    return this.mapTimetableResponse(updated);
  }

  // ==========================================
  // CATALOG QUERY METHOD
  // ==========================================

  async getCurrentForBatch(
    batchId: string,
    dateStr?: string,
  ): Promise<TimetableResponse | null> {
    const targetDate = dateStr
      ? new Date(`${dateStr}T00:00:00.000Z`)
      : new Date(`${this.clockService.todayIst()}T00:00:00.000Z`);

    const timetable = await this.prisma.timetable.findFirst({
      where: {
        batchId,
        status: PrismaTimetableStatus.ACTIVE,
        effectiveFrom: { lte: targetDate },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: targetDate } }],
      },
      include: { slots: true },
      orderBy: { effectiveFrom: 'desc' },
    });

    if (!timetable) return null;

    return this.mapTimetableResponse(timetable);
  }
}
