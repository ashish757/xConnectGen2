import { Injectable } from '@nestjs/common';
import {
  BatchGroup,
  calculatePeriodTimes,
  DaySettingsConfig,
  ErrorCode,
  SlotConflictDetail,
  SlotKind,
  SubGroup,
} from '@xconnect/contracts';
import { RpcException } from '@nestjs/microservices';
import { ClockService } from '../clock/clock.service';

export interface SlotTimeInfo {
  startTime: string;
  endTime: string;
  startMinutes: number;
  endMinutes: number;
}

export interface CandidateSlot {
  id?: string;
  dayOfWeek: number;
  periodNumber: number;
  durationPeriods: number;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  teacherId: string;
  teacherName: string;
  room?: string | null;
  kind: SlotKind;
  subGroup?: SubGroup | null;
  subGroupKey: string;
}

export interface ResolvedSlot extends CandidateSlot {
  timeInfo: SlotTimeInfo;
  timetableId: string;
  batchCode: string;
  batchGroup: BatchGroup;
}

export interface TimetableInfo {
  id: string;
  batchId: string;
  batchCode: string;
  batchGroup: BatchGroup;
  effectiveFrom: string | Date;
  effectiveTo?: string | Date | null;
}

@Injectable()
export class TimetableConflictService {
  constructor(private readonly clockService: ClockService) {}

  /**
   * Checks whether two date ranges [fromA, toA ?? infinity) and [fromB, toB ?? infinity) overlap.
   */
  doDatesOverlap(
    fromA: string | Date,
    toA: string | Date | null | undefined,
    fromB: string | Date,
    toB: string | Date | null | undefined,
  ): boolean {
    const startA =
      typeof fromA === 'string'
        ? fromA.slice(0, 10)
        : fromA.toISOString().slice(0, 10);
    const endA = toA
      ? typeof toA === 'string'
        ? toA.slice(0, 10)
        : toA.toISOString().slice(0, 10)
      : '9999-12-31';

    const startB =
      typeof fromB === 'string'
        ? fromB.slice(0, 10)
        : fromB.toISOString().slice(0, 10);
    const endB = toB
      ? typeof toB === 'string'
        ? toB.slice(0, 10)
        : toB.toISOString().slice(0, 10)
      : '9999-12-31';

    return startA <= endB && startB <= endA;
  }

  /**
   * Validates slot kind and sub-group rules.
   * LECTURE: subGroup must be null/undefined.
   * LAB: subGroup may be null (ALL), G1, or G2.
   */
  validateSlotKindAndSubGroup(
    kind: SlotKind,
    subGroup?: SubGroup | null,
  ): { subGroup: SubGroup | null; subGroupKey: string } {
    if (kind === SlotKind.LECTURE) {
      if (subGroup !== null && subGroup !== undefined) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'Lecture slots cannot have a sub-group',
        });
      }
      return { subGroup: null, subGroupKey: 'ALL' };
    }

    if (kind === SlotKind.LAB) {
      if (!subGroup) {
        return { subGroup: null, subGroupKey: 'ALL' };
      }
      if (subGroup !== SubGroup.G1 && subGroup !== SubGroup.G2) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: `Invalid subGroup '${subGroup}' for lab slot. Must be G1, G2, or null`,
        });
      }
      return { subGroup, subGroupKey: subGroup };
    }

    throw new RpcException({
      code: ErrorCode.VALIDATION_FAILED,
      message: `Unknown slot kind: ${kind}`,
    });
  }

  /**
   * Resolves slot times from DaySettings and checks bounds and lunch constraints.
   */
  resolveSlotTimes(
    periodNumber: number,
    durationPeriods: number,
    settings: import('@xconnect/contracts').DaySettingsConfig,
    lunchAfterPeriod: number,
  ): SlotTimeInfo {
    if (durationPeriods < 1 || durationPeriods > 4) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `Slot durationPeriods must be between 1 and 4 (received ${durationPeriods})`,
      });
    }

    const endPeriodNumber = periodNumber + durationPeriods - 1;

    // Check bounds
    if (periodNumber < 1 || endPeriodNumber > settings.lecturesPerDay) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: `Slot period range P${periodNumber}-P${endPeriodNumber} exceeds day limit (1 to ${settings.lecturesPerDay})`,
      });
    }

    // Check lunch boundary and short break boundaries: no multi-period slot may span across lunch or short breaks
    const shortBreaks = settings.shortBreaks || [];
    for (let p = periodNumber; p < endPeriodNumber; p++) {
      if (p === lunchAfterPeriod) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: `Slot cannot span across lunch break (lunch is after period ${p})`,
        });
      }
      for (const b of shortBreaks) {
        if (p === b.afterPeriod) {
          throw new RpcException({
            code: ErrorCode.VALIDATION_FAILED,
            message: `Slot cannot span across short break (short break is after period ${p})`,
          });
        }
      }
      if (settings.breakAfterPeriod && p === settings.breakAfterPeriod) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: `Slot cannot span across short break (short break is after period ${p})`,
        });
      }
    }

    const startTiming = calculatePeriodTimes(periodNumber, settings, lunchAfterPeriod);
    const endTiming = calculatePeriodTimes(endPeriodNumber, settings, lunchAfterPeriod);

    return {
      startTime: startTiming.startTime,
      endTime: endTiming.endTime,
      startMinutes: startTiming.startMinutes,
      endMinutes: endTiming.endMinutes,
    };
  }

  /**
   * Checks whether two slots overlap in clock time.
   */
  doClockTimesOverlap(
    startMin1: number,
    endMin1: number,
    startMin2: number,
    endMin2: number,
  ): boolean {
    return Math.max(startMin1, startMin2) < Math.min(endMin1, endMin2);
  }

  /**
   * Checks whether two periods overlap for the same timetable.
   */
  doPeriodsOverlap(
    p1: number,
    dur1: number,
    p2: number,
    dur2: number,
  ): boolean {
    const start1 = p1;
    const end1 = p1 + dur1 - 1;
    const start2 = p2;
    const end2 = p2 + dur2 - 1;

    return Math.max(start1, start2) <= Math.min(end1, end2);
  }

  /**
   * Validates intra-timetable slot collisions (same batch, same day).
   * Rules:
   * - Whole-batch slot ('ALL') conflicts with ANY other slot in the overlapping periods.
   * - Same subgroup ('G1' and 'G1' or 'G2' and 'G2') cannot have multiple slots in overlapping periods.
   * - 'G1' and 'G2' can run concurrently in the same periods (unless same teacher).
   */
  checkIntraTimetableBatchCollisions(
    slots: CandidateSlot[],
  ): SlotConflictDetail[] {
    const conflicts: SlotConflictDetail[] = [];

    for (let i = 0; i < slots.length; i++) {
      const s1 = slots[i];
      for (let j = i + 1; j < slots.length; j++) {
        const s2 = slots[j];

        if (s1.dayOfWeek !== s2.dayOfWeek) continue;

        if (
          this.doPeriodsOverlap(
            s1.periodNumber,
            s1.durationPeriods,
            s2.periodNumber,
            s2.durationPeriods,
          )
        ) {
          // If either is ALL, or both have same subGroupKey -> collision!
          const isBothSubgroupSplit =
            (s1.subGroupKey === 'G1' && s2.subGroupKey === 'G2') ||
            (s1.subGroupKey === 'G2' && s2.subGroupKey === 'G1');

          if (!isBothSubgroupSplit) {
            conflicts.push({
              type: 'BATCH_CONFLICT',
              dayOfWeek: s1.dayOfWeek,
              slot1: {
                timetableId: '',
                batchCode: '',
                periodNumber: s1.periodNumber,
                timeRange: `P${s1.periodNumber} (${s1.subGroupKey})`,
                subjectCode: s1.subjectCode,
              },
              slot2: {
                timetableId: '',
                batchCode: '',
                periodNumber: s2.periodNumber,
                timeRange: `P${s2.periodNumber} (${s2.subGroupKey})`,
                subjectCode: s2.subjectCode,
              },
              message: `Intra-batch collision on day ${s1.dayOfWeek}: ${s1.subGroupKey} slot at P${s1.periodNumber} conflicts with ${s2.subGroupKey} slot at P${s2.periodNumber}`,
            });
          }
        }
      }
    }

    return conflicts;
  }

  /**
   * Checks teacher clock-time conflicts between a list of target slots and other resolved slots.
   */
  checkTeacherClockConflicts(
    targetSlots: ResolvedSlot[],
    otherSlots: ResolvedSlot[],
  ): SlotConflictDetail[] {
    const conflicts: SlotConflictDetail[] = [];

    for (const tSlot of targetSlots) {
      for (const oSlot of otherSlots) {
        // Skip identical slot ID if updating
        if (tSlot.id && oSlot.id && tSlot.id === oSlot.id) continue;

        // Same teacher, same day of week
        if (
          tSlot.teacherId === oSlot.teacherId &&
          tSlot.dayOfWeek === oSlot.dayOfWeek
        ) {
          // Check clock-time overlap
          if (
            this.doClockTimesOverlap(
              tSlot.timeInfo.startMinutes,
              tSlot.timeInfo.endMinutes,
              oSlot.timeInfo.startMinutes,
              oSlot.timeInfo.endMinutes,
            )
          ) {
            conflicts.push({
              type: 'TEACHER_CONFLICT',
              teacherId: tSlot.teacherId,
              teacherName: tSlot.teacherName,
              dayOfWeek: tSlot.dayOfWeek,
              slot1: {
                timetableId: tSlot.timetableId,
                batchCode: tSlot.batchCode,
                periodNumber: tSlot.periodNumber,
                timeRange: `${tSlot.timeInfo.startTime}-${tSlot.timeInfo.endTime}`,
                subjectCode: tSlot.subjectCode,
              },
              slot2: {
                timetableId: oSlot.timetableId,
                batchCode: oSlot.batchCode,
                periodNumber: oSlot.periodNumber,
                timeRange: `${oSlot.timeInfo.startTime}-${oSlot.timeInfo.endTime}`,
                subjectCode: oSlot.subjectCode,
              },
              message: `Teacher ${tSlot.teacherName} has overlapping slot on Day ${tSlot.dayOfWeek} (${tSlot.timeInfo.startTime}-${tSlot.timeInfo.endTime} for ${tSlot.batchCode} vs ${oSlot.timeInfo.startTime}-${oSlot.timeInfo.endTime} for ${oSlot.batchCode})`,
            });
          }
        }
      }
    }

    return conflicts;
  }
}
