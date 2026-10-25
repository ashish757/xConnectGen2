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
  roomLabel?: string | null;
  kind: SlotKind;
  subGroup?: SubGroup | null;
  subGroupKey: string;
  sectionPartition?: string | null;
  sectionCode?: string | null;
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
   * Validates section partition and code or legacy sub-group rules.
   */
  validateSectionAndSubGroup(
    kind: SlotKind,
    subGroup?: SubGroup | null,
    sectionPartition?: string | null,
    sectionCode?: string | null,
  ): {
    subGroup: SubGroup | null;
    sectionPartition: string | null;
    sectionCode: string | null;
    subGroupKey: string;
  } {
    const rawPartition = (sectionPartition || '').trim().toUpperCase();
    const rawCode = (sectionCode || '').trim().toUpperCase();

    if (rawPartition || rawCode) {
      if (!rawPartition || !rawCode) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'Both sectionPartition and sectionCode must be provided if one is present',
        });
      }
      const partitionRegex = /^[A-Z0-9_-]{1,30}$/;
      const codeRegex = /^[A-Z0-9_-]{1,30}$/;
      if (!partitionRegex.test(rawPartition)) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: `Invalid sectionPartition '${rawPartition}'. Must be 1-30 alphanumeric characters, hyphens, or underscores`,
        });
      }

      const codeItems = rawCode
        .split(',')
        .map((c) => c.trim().toUpperCase())
        .filter(Boolean);

      if (codeItems.length === 0) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: 'sectionCode cannot be empty',
        });
      }

      for (const item of codeItems) {
        if (!codeRegex.test(item)) {
          throw new RpcException({
            code: ErrorCode.VALIDATION_FAILED,
            message: `Invalid sectionCode item '${item}'. Must be 1-30 alphanumeric characters, hyphens, or underscores`,
          });
        }
      }

      const uniqueCodes = Array.from(new Set(codeItems)).sort();
      const cleanCode = uniqueCodes.join(',');

      let mappedSubGroup: SubGroup | null = null;
      if (rawPartition === 'LAB' && uniqueCodes.length === 1 && (uniqueCodes[0] === 'G1' || uniqueCodes[0] === 'G2')) {
        mappedSubGroup = uniqueCodes[0] as SubGroup;
      }

      return {
        subGroup: mappedSubGroup,
        sectionPartition: rawPartition,
        sectionCode: cleanCode,
        subGroupKey: `${rawPartition}:${cleanCode}`,
      };
    }

    if (subGroup) {
      if (subGroup !== SubGroup.G1 && subGroup !== SubGroup.G2) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: `Invalid subGroup '${subGroup}'. Must be G1, G2, or null`,
        });
      }
      return {
        subGroup,
        sectionPartition: 'LAB',
        sectionCode: subGroup,
        subGroupKey: `LAB:${subGroup}`,
      };
    }

    return {
      subGroup: null,
      sectionPartition: null,
      sectionCode: null,
      subGroupKey: 'ALL',
    };
  }

  /**
   * Legacy validator maintained for backwards compatibility.
   */
  validateSlotKindAndSubGroup(
    kind: SlotKind,
    subGroup?: SubGroup | null,
  ): { subGroup: SubGroup | null; subGroupKey: string } {
    if (kind === SlotKind.LECTURE && subGroup) {
      throw new RpcException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'Lecture slots cannot have a sub-group',
      });
    }
    const res = this.validateSectionAndSubGroup(kind, subGroup, null, null);
    return {
      subGroup: res.subGroup,
      subGroupKey: res.subGroupKey === 'LAB:G1' ? 'G1' : res.subGroupKey === 'LAB:G2' ? 'G2' : res.subGroupKey,
    };
  }

  /**
   * Resolves slot times from DaySettings and checks bounds and lunch constraints.
   * Only LAB slots are prohibited from spanning across short breaks; regular lectures may span short breaks.
   */
  resolveSlotTimes(
    periodNumber: number,
    durationPeriods: number,
    settings: import('@xconnect/contracts').DaySettingsConfig,
    lunchAfterPeriod: number,
    kind?: SlotKind,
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

    // Check lunch boundary and short break boundaries
    // No multi-period slot may span across lunch; only LAB slots are prohibited from spanning short breaks
    const shortBreaks = settings.shortBreaks || [];
    for (let p = periodNumber; p < endPeriodNumber; p++) {
      if (p === lunchAfterPeriod) {
        throw new RpcException({
          code: ErrorCode.VALIDATION_FAILED,
          message: `Slot cannot span across lunch break (lunch is after period ${p})`,
        });
      }
      if (kind === SlotKind.LAB) {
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
          // Normalize partitions and codes
          const isS1Whole =
            !s1.sectionPartition && (!s1.subGroupKey || s1.subGroupKey === 'ALL');
          const isS2Whole =
            !s2.sectionPartition && (!s2.subGroupKey || s2.subGroupKey === 'ALL');

          let hasConflict = false;
          let reason = '';

          // Rule (a): A whole-batch slot conflicts with ANY other slot in the overlapping periods.
          if (isS1Whole || isS2Whole) {
            hasConflict = true;
            reason = `Whole-batch slot at P${isS1Whole ? s1.periodNumber : s2.periodNumber} conflicts with concurrent slot at P${isS1Whole ? s2.periodNumber : s1.periodNumber}`;
          } else {
            // Both are section slots
            const part1 =
              s1.sectionPartition ||
              (s1.subGroupKey.includes(':')
                ? s1.subGroupKey.split(':')[0]
                : 'LAB');
            const code1 =
              s1.sectionCode ||
              (s1.subGroupKey.includes(':')
                ? s1.subGroupKey.split(':')[1]
                : s1.subGroupKey);

            const part2 =
              s2.sectionPartition ||
              (s2.subGroupKey.includes(':')
                ? s2.subGroupKey.split(':')[0]
                : 'LAB');
            const code2 =
              s2.sectionCode ||
              (s2.subGroupKey.includes(':')
                ? s2.subGroupKey.split(':')[1]
                : s2.subGroupKey);

            const codes1 = (code1 || '')
              .split(',')
              .map((c) => c.trim().toUpperCase())
              .filter(Boolean);
            const codes2 = (code2 || '')
              .split(',')
              .map((c) => c.trim().toUpperCase())
              .filter(Boolean);

            const intersecting = codes1.filter((c) => codes2.includes(c));

            if (intersecting.length > 0) {
              hasConflict = true;
              reason = `Duplicate section assignment in concurrent slots: '${intersecting.join(', ')}'`;
            } else if (
              part1 !== part2 &&
              !(
                ['LAB', 'GROUP'].includes(part1) &&
                ['LAB', 'GROUP'].includes(part2)
              )
            ) {
              hasConflict = true;
              reason = `Partition mismatch in concurrent slots: '${part1}' vs '${part2}'`;
            }
          }

          if (hasConflict) {
            const label1 =
              s1.sectionPartition && s1.sectionCode
                ? `${s1.sectionPartition}:${s1.sectionCode}`
                : s1.subGroupKey;
            const label2 =
              s2.sectionPartition && s2.sectionCode
                ? `${s2.sectionPartition}:${s2.sectionCode}`
                : s2.subGroupKey;

            conflicts.push({
              type: 'BATCH_CONFLICT',
              dayOfWeek: s1.dayOfWeek,
              slot1: {
                timetableId: '',
                batchCode: '',
                periodNumber: s1.periodNumber,
                timeRange: `P${s1.periodNumber} (${label1})`,
                subjectCode: s1.subjectCode,
              },
              slot2: {
                timetableId: '',
                batchCode: '',
                periodNumber: s2.periodNumber,
                timeRange: `P${s2.periodNumber} (${label2})`,
                subjectCode: s2.subjectCode,
              },
              message: `Intra-batch collision on day ${s1.dayOfWeek}: ${reason}`,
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
