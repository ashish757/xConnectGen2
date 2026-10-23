import { Inject, Injectable, Logger, Optional, forwardRef } from '@nestjs/common';
import { ClientProxy, RpcException } from '@nestjs/microservices';
import { firstValueFrom, timeout } from 'rxjs';
import {
  ActorContext,
  AddSlotPayload,
  BatchGroup,
  BellPeriodItem,
  CatalogBatchDetail,
  CatalogTeachersByIdsResponse,
  CreateTimetablePayload,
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
    @Inject(SERVICES.USER) private readonly userClient: ClientProxy,
    @Optional()
    @Inject(forwardRef(() => LectureGenerationService))
    private readonly lectureGenService?: LectureGenerationService,
  ) {}

  /**
   * Fetches the bell schedule periods for a given batch group.
   */
  async getBellPeriodsForGroup(batchGroupIdOrGroup?: string | null): Promise<BellPeriodItem[]> {
    if (!batchGroupIdOrGroup) {
      return [];
    }

    let schedule: any = null;
    const bellClient = this.prisma.bellSchedule as any;
    if (batchGroupIdOrGroup.includes('-') && typeof bellClient.findUnique === 'function') {
      schedule = await bellClient.findUnique({
        where: { batchGroupId: batchGroupIdOrGroup },
        include: {
          periods: {
            orderBy: { periodNumber: 'asc' },
          },
        },
      });
    }

    if (!schedule) {
      if (typeof bellClient.findFirst === 'function') {
        schedule = await bellClient.findFirst({
          where: {
            OR: [
              { batchGroupId: batchGroupIdOrGroup },
              { batchGroup: batchGroupIdOrGroup as PrismaBatchGroup },
            ],
          },
          include: {
            periods: {
              orderBy: { periodNumber: 'asc' },
            },
          },
        });
      } else if (typeof bellClient.findUnique === 'function') {
        schedule = await bellClient.findUnique({
          where: {
            batchGroup: batchGroupIdOrGroup as any,
          },
          include: {
            periods: {
              orderBy: { periodNumber: 'asc' },
            },
          },
        });
      }
    }

    if (!schedule || schedule.periods.length === 0) {
      throw new RpcException({
        code: ErrorCode.NOT_FOUND,
        message: `Bell schedule for batch group ${batchGroupIdOrGroup} not found`,
      });
    }

    return schedule.periods.map((p: any) => ({
      id: p.id,
      periodNumber: p.periodNumber,
      startTime: p.startTime,
      endTime: p.endTime,
      lunchAfter: p.lunchAfter,
    }));
  }

  /**
   * Helper to map a raw Prisma Timetable + slots to TimetableResponse.
   */
  private async mapTimetableResponse(
    timetable: any,
    bellPeriodsMap?: Map<string, BellPeriodItem[]>,
  ): Promise<TimetableResponse> {
    const groupKey = timetable.batchGroupId || (timetable.batchGroup as string);
    let periods: BellPeriodItem[];

    if (bellPeriodsMap && bellPeriodsMap.has(groupKey)) {
      periods = bellPeriodsMap.get(groupKey)!;
    } else {
      periods = await this.getBellPeriodsForGroup(groupKey);
      if (bellPeriodsMap) bellPeriodsMap.set(groupKey, periods);
    }

    const periodsByNum = new Map(periods.map((p) => [p.periodNumber, p]));

    const slots: TimetableSlotResponse[] = (timetable.slots || [])
      .map((slot: any) => {
        const startBp = periodsByNum.get(slot.periodNumber);
        const endBp = periodsByNum.get(
          slot.periodNumber + (slot.durationPeriods || 1) - 1,
        );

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
          room: slot.room,
          kind: slot.kind as SlotKind,
          subGroup: (slot.subGroup as SubGroup) || null,
          subGroupKey: slot.subGroupKey,
          startTime: startBp ? startBp.startTime : undefined,
          endTime: endBp ? endBp.endTime : undefined,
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
      effectiveFrom: timetable.effectiveFrom.toISOString().slice(0, 10),
      effectiveTo: timetable.effectiveTo
        ? timetable.effectiveTo.toISOString().slice(0, 10)
        : null,
      status: timetable.status as TimetableStatus,
      needsReview: timetable.needsReview ?? false,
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

      if (!batch.batchGroup) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: `Batch '${batch.code}' has no assigned batchGroup`,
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
   * Resolves slots from a timetable with their clock times for conflict checking.
   */
  private async resolveTimetableSlots(
    timetable: any,
    bellPeriodsMap: Map<BatchGroup, BellPeriodItem[]>,
  ): Promise<ResolvedSlot[]> {
    const batchGroup = timetable.batchGroup as BatchGroup;
    let periods: BellPeriodItem[];

    if (bellPeriodsMap.has(batchGroup)) {
      periods = bellPeriodsMap.get(batchGroup)!;
    } else {
      periods = await this.getBellPeriodsForGroup(batchGroup);
      bellPeriodsMap.set(batchGroup, periods);
    }

    const resolved: ResolvedSlot[] = [];

    for (const slot of timetable.slots || []) {
      const timeInfo = this.conflictService.resolveSlotTimes(
        slot.periodNumber,
        slot.durationPeriods || 1,
        periods,
        batchGroup,
      );

      resolved.push({
        id: slot.id,
        timetableId: timetable.id,
        batchCode: timetable.batchCode,
        batchGroup,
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
    const { actor, batchId, name, effectiveFrom, effectiveTo } = payload;

    if (effectiveTo && effectiveTo < effectiveFrom) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'effectiveTo cannot be before effectiveFrom',
      });
    }

    // Validate batch
    const batch = await this.validateBatch(actor, batchId);

    const created = await this.prisma.$transaction(async (tx) => {
      const timetable = await tx.timetable.create({
        data: {
          batchId: batch.id,
          batchCode: batch.code,
          batchGroup: batch.batchGroup as PrismaBatchGroup,
          batchGroupId: (batch as any).batchGroupId || null,
          batchGroupName: (batch as any).batchGroupName || null,
          name: name.trim(),
          effectiveFrom: new Date(`${effectiveFrom}T00:00:00.000Z`),
          effectiveTo: effectiveTo
            ? new Date(`${effectiveTo}T00:00:00.000Z`)
            : null,
          status: PrismaTimetableStatus.DRAFT,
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
            { field: 'effectiveFrom', to: effectiveFrom },
            { field: 'effectiveTo', to: effectiveTo || null },
            { field: 'status', to: timetable.status },
          ],
        },
        tx,
      );

      return timetable;
    });

    return this.mapTimetableResponse(created);
  }

  async update(payload: UpdateTimetablePayload): Promise<TimetableResponse> {
    const { actor, id, name, effectiveFrom, effectiveTo } = payload;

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

    const updated = await this.prisma.$transaction(async (tx) => {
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
        },
        include: { slots: true },
      });

      const changes: any[] = [];
      if (name !== undefined) changes.push({ field: 'name', from: existing.name, to: timetable.name });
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

    const bellPeriodsMap = new Map<string, BellPeriodItem[]>();
    const items = await Promise.all(
      timetables.map((t) => this.mapTimetableResponse(t, bellPeriodsMap)),
    );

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

    const bellPeriodsMap = new Map<string, BellPeriodItem[]>();
    const items = await Promise.all(
      reviewTimetables.map((t) => this.mapTimetableResponse(t, bellPeriodsMap)),
    );

    return {
      items,
      total: items.length,
      page: 1,
      pageSize: items.length || 10,
    };
  }

  async setStatus(payload: SetTimetableStatusPayload): Promise<TimetableResponse> {
    const { actor, id, status } = payload;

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
      return this.mapTimetableResponse(existing);
    }

    // Activation validation: DRAFT -> ACTIVE
    if (status === TimetableStatus.ACTIVE) {
      if (!existing.slots || existing.slots.length === 0) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'Cannot activate a timetable with no slots',
        });
      }

      // Check no other ACTIVE timetable exists for this batch overlapping in dates
      const otherActiveForBatch = await this.prisma.timetable.findMany({
        where: {
          batchId: existing.batchId,
          status: PrismaTimetableStatus.ACTIVE,
          id: { not: existing.id },
        },
      });

      for (const other of otherActiveForBatch) {
        if (
          this.conflictService.doDatesOverlap(
            existing.effectiveFrom,
            existing.effectiveTo,
            other.effectiveFrom,
            other.effectiveTo,
          )
        ) {
          throw new RpcException({
            code: ErrorCode.CONFLICT,
            message: `An active timetable for batch ${existing.batchCode} already exists in overlapping date range (${other.effectiveFrom.toISOString().slice(0, 10)} to ${other.effectiveTo ? other.effectiveTo.toISOString().slice(0, 10) : 'ongoing'})`,
          });
        }
      }

      // Complete teacher conflict check across ALL other active timetables with overlapping dates
      const allOtherActive = await this.prisma.timetable.findMany({
        where: {
          status: PrismaTimetableStatus.ACTIVE,
          id: { not: existing.id },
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

      const bellPeriodsMap = new Map<BatchGroup, BellPeriodItem[]>();
      const currentResolvedSlots = await this.resolveTimetableSlots(
        existing,
        bellPeriodsMap,
      );

      const otherResolvedSlots: ResolvedSlot[] = [];
      for (const other of overlappingActive) {
        const slots = await this.resolveTimetableSlots(other, bellPeriodsMap);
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

    if (status === TimetableStatus.ACTIVE && this.lectureGenService) {
      try {
        await this.lectureGenService.generateOnActivation(updated);
      } catch (err: any) {
        this.logger.warn(`Lecture generation on activation warned: ${err.message}`);
      }
    }

    return this.mapTimetableResponse(updated);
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
      kind,
      subGroup,
    } = payload;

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

    // Validate kind and subGroup rules
    const { subGroup: cleanSubGroup, subGroupKey } =
      this.conflictService.validateSlotKindAndSubGroup(kind, subGroup);

    // Validate bell periods and lunch constraint
    const bellPeriods = await this.getBellPeriodsForGroup(
      timetable.batchGroup as BatchGroup,
    );
    const timeInfo = this.conflictService.resolveSlotTimes(
      periodNumber,
      durationPeriods,
      bellPeriods,
      timetable.batchGroup as BatchGroup,
    );

    // Validate subject and teacher
    const [subjectMap, teacherMap] = await Promise.all([
      this.validateSubjects([subjectId]),
      this.validateTeachers(actor, [teacherId]),
    ]);

    const subject = subjectMap.get(subjectId)!;
    const teacherName = teacherMap.get(teacherId)!;

    const candidateSlot: CandidateSlot = {
      dayOfWeek,
      periodNumber,
      durationPeriods,
      subjectId,
      subjectCode: subject.code,
      subjectName: subject.name,
      teacherId,
      teacherName,
      room,
      kind,
      subGroup: cleanSubGroup,
      subGroupKey,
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
    const bellPeriodsMap = new Map<BatchGroup, BellPeriodItem[]>([
      [timetable.batchGroup as BatchGroup, bellPeriods],
    ]);

    const currentResolvedSlots = await this.resolveTimetableSlots(
      timetable,
      bellPeriodsMap,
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

    // 2. Check teacher conflicts against other ACTIVE or DRAFT timetables with overlapping dates
    const otherTimetables = await this.prisma.timetable.findMany({
      where: {
        id: { not: timetable.id },
        status: { in: [PrismaTimetableStatus.ACTIVE, PrismaTimetableStatus.DRAFT] },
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
      const slots = await this.resolveTimetableSlots(other, bellPeriodsMap);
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
          room: room || null,
          kind: kind as PrismaSlotKind,
          subGroup: cleanSubGroup ? (cleanSubGroup as PrismaSubGroup) : null,
          subGroupKey,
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
    const room =
      payload.room !== undefined ? payload.room || null : existingSlot.room;

    // Validate kind and subGroup rules
    const { subGroup: cleanSubGroup, subGroupKey } =
      this.conflictService.validateSlotKindAndSubGroup(kind, subGroup);

    // Validate bell schedule
    const bellPeriods = await this.getBellPeriodsForGroup(
      timetable.batchGroup as BatchGroup,
    );
    const timeInfo = this.conflictService.resolveSlotTimes(
      periodNumber,
      durationPeriods,
      bellPeriods,
      timetable.batchGroup as BatchGroup,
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
      room,
      kind,
      subGroup: cleanSubGroup,
      subGroupKey,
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
    const bellPeriodsMap = new Map<BatchGroup, BellPeriodItem[]>([
      [timetable.batchGroup as BatchGroup, bellPeriods],
    ]);

    const otherResolvedInTimetable: ResolvedSlot[] = otherSlotsInTimetable.map(
      (s) => ({
        ...s,
        timetableId: timetable.id,
        batchCode: timetable.batchCode,
        batchGroup: timetable.batchGroup as BatchGroup,
        timeInfo: this.conflictService.resolveSlotTimes(
          s.periodNumber,
          s.durationPeriods,
          bellPeriods,
          timetable.batchGroup as BatchGroup,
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

    // External teacher conflicts
    const otherTimetables = await this.prisma.timetable.findMany({
      where: {
        id: { not: timetable.id },
        status: { in: [PrismaTimetableStatus.ACTIVE, PrismaTimetableStatus.DRAFT] },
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
      const slots = await this.resolveTimetableSlots(other, bellPeriodsMap);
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
          room,
          kind: kind as PrismaSlotKind,
          subGroup: cleanSubGroup ? (cleanSubGroup as PrismaSubGroup) : null,
          subGroupKey,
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

    const bellPeriods = await this.getBellPeriodsForGroup(
      timetable.batchGroup as BatchGroup,
    );

    // Batch validate all subjects and teachers
    const subjectIds = slotInputs.map((s) => s.subjectId);
    const teacherIds = slotInputs.map((s) => s.teacherId);

    const [subjectMap, teacherMap] = await Promise.all([
      this.validateSubjects(subjectIds),
      this.validateTeachers(actor, teacherIds),
    ]);

    // Build candidate slots and resolved slots
    const candidateSlots: CandidateSlot[] = [];
    const targetResolvedSlots: ResolvedSlot[] = [];

    for (const input of slotInputs) {
      const { subGroup: cleanSubGroup, subGroupKey } =
        this.conflictService.validateSlotKindAndSubGroup(
          input.kind,
          input.subGroup,
        );

      const durationPeriods =
        input.durationPeriods || (input.kind === SlotKind.LAB ? 2 : 1);

      const timeInfo = this.conflictService.resolveSlotTimes(
        input.periodNumber,
        durationPeriods,
        bellPeriods,
        timetable.batchGroup as BatchGroup,
      );

      const subject = subjectMap.get(input.subjectId)!;
      const teacherName = teacherMap.get(input.teacherId)!;

      const cSlot: CandidateSlot = {
        dayOfWeek: input.dayOfWeek,
        periodNumber: input.periodNumber,
        durationPeriods,
        subjectId: input.subjectId,
        subjectCode: subject.code,
        subjectName: subject.name,
        teacherId: input.teacherId,
        teacherName,
        room: input.room || null,
        kind: input.kind,
        subGroup: cleanSubGroup,
        subGroupKey,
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

    // 3. Inter-timetable teacher collision check (ACTIVE & DRAFT)
    const bellPeriodsMap = new Map<BatchGroup, BellPeriodItem[]>([
      [timetable.batchGroup as BatchGroup, bellPeriods],
    ]);

    const otherTimetables = await this.prisma.timetable.findMany({
      where: {
        id: { not: timetable.id },
        status: { in: [PrismaTimetableStatus.ACTIVE, PrismaTimetableStatus.DRAFT] },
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
      const slots = await this.resolveTimetableSlots(other, bellPeriodsMap);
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
            kind: s.kind as PrismaSlotKind,
            subGroup: s.subGroup ? (s.subGroup as PrismaSubGroup) : null,
            subGroupKey: s.subGroupKey,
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

    return this.mapTimetableResponse(updated, bellPeriodsMap);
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
