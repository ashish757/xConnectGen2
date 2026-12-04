import { Inject, Injectable, Logger } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { firstValueFrom, timeout } from 'rxjs';
import {
  ActorContext,
  BatchGroup,
  BatchStatus,
  CatalogTeachersByShortCodesResponse,
  ImportPlannedAction,
  ImportRowError,
  ImportRowStatus,
  LookupBatchesByCodesResponse,
  LookupTeachersByEmailsResponse,
  SERVICES,
  SlotKind,
  SubGroup,
  TimetableImportRowFields,
  USER_ADMIN_PATTERNS,
  USER_CATALOG_PATTERNS,
  UserStatus,
  calculatePeriodTimes,
  parseHHmmToMinutes,
} from '@xconnect/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { DaySettingsService } from '../day-settings/day-settings.service';
import { RawRowData, ValidatedRowResult } from './import.types';
import { TimetableStatus as PrismaTimetableStatus } from '../generated/prisma/client';

function parseDay(val: string): number | null {
  const s = val.trim().toLowerCase();
  if (s === '1' || s === 'mon' || s === 'monday') return 1;
  if (s === '2' || s === 'tue' || s === 'tues' || s === 'tuesday') return 2;
  if (s === '3' || s === 'wed' || s === 'wednesday') return 3;
  if (s === '4' || s === 'thu' || s === 'thur' || s === 'thurs' || s === 'thursday') return 4;
  if (s === '5' || s === 'fri' || s === 'friday') return 5;
  return null;
}

function parseDate(val: string): string | null {
  const s = val.trim();
  // Check ISO YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const d = new Date(`${s}T00:00:00.000Z`);
    if (!isNaN(d.getTime())) return s;
  }
  // Check DD-MM-YYYY or DD/MM/YYYY
  const dmyMatch = s.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
  if (dmyMatch) {
    const [, day, month, year] = dmyMatch;
    const iso = `${year}-${month}-${day}`;
    const d = new Date(`${iso}T00:00:00.000Z`);
    if (!isNaN(d.getTime())) return iso;
  }
  return null;
}

function timeToMinutes(timeStr: string): number {
  return parseHHmmToMinutes(timeStr);
}

export interface TimetableImportMetadata {
  name?: string;
  notes?: string;
  effectiveFrom?: string;
  effectiveTo?: string | null;
  lunchAfterPeriod?: number;
  activateOnCommit?: boolean;
}

@Injectable()
export class ImportValidatorService {
  private readonly logger = new Logger(ImportValidatorService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly daySettingsService: DaySettingsService,
    @Inject(SERVICES.USER)
    private readonly userClient: ClientProxy,
  ) {}

  async validateRows(
    actor: ActorContext,
    rawRows: RawRowData[],
    metadata?: TimetableImportMetadata,
  ): Promise<ValidatedRowResult[]> {
    const rowResults: {
      rowNumber: number;
      raw: Record<string, string | undefined>;
      errors: ImportRowError[];
      parsed: {
        batchCode: string;
        dayOfWeek: number | null;
        periodNumber: number | null;
        durationPeriods: number;
        subjectCode: string;
        subjectDepartmentCode?: string;
        subjectName?: string;
        teacherRaw: string;
        teacherKey: string;
        isEmailTeacher: boolean;
        kind: SlotKind | null;
        subGroup: SubGroup | null;
        subGroupKey: string;
        sectionPartition: string | null;
        sectionCode: string | null;
        room?: string | null;
        effectiveFrom: string | null;
        effectiveTo?: string | null;
        lunchAfterPeriod: number;
      };
    }[] = [];

    const batchCodesSet = new Set<string>();
    const teacherEmailsSet = new Set<string>();
    const teacherShortCodesSet = new Set<string>();
    const subjectCodesSet = new Set<string>();

    for (const r of rawRows) {
      const errors: ImportRowError[] = [];
      const raw = r.raw;

      // 1. Batch Code
      const batchCode = (raw['batch_code'] || '').trim();
      if (!batchCode) {
        errors.push({
          field: 'batch_code',
          code: 'REQUIRED',
          message: 'batch_code is required',
        });
      } else {
        batchCodesSet.add(batchCode);
      }

      // 2. Day
      const dayRaw = (raw['day'] || '').trim();
      const dayOfWeek = parseDay(dayRaw);
      if (dayOfWeek === null) {
        errors.push({
          field: 'day',
          code: 'INVALID_DAY',
          message: `day '${dayRaw}' is invalid: must be 1 to 5 or Monday to Friday`,
        });
      }

      // 3. Period
      const periodRaw = (raw['period'] || '').trim();
      const periodNumber = parseInt(periodRaw, 10);
      if (isNaN(periodNumber) || periodNumber < 1 || periodNumber > 10) {
        errors.push({
          field: 'period',
          code: 'INVALID_PERIOD',
          message: `period '${periodRaw}' must be an integer between 1 and 8`,
        });
      }

      // 4. Periods (Duration)
      const durRaw = (raw['periods'] || raw['duration'] || raw['duration_periods'] || '').trim();
      let durationPeriods = 1;
      if (durRaw) {
        const d = parseInt(durRaw, 10);
        if (isNaN(d) || d < 1 || d > 4) {
          errors.push({
            field: 'periods',
            code: 'INVALID_DURATION',
            message: 'periods must be a positive integer between 1 and 4',
          });
        } else {
          durationPeriods = d;
        }
      }

      // 5. Kind
      const kindRaw = (raw['kind'] || '').trim().toUpperCase();
      let kind: SlotKind | null = null;
      if (kindRaw === 'LECTURE' || kindRaw === 'THEORY') {
        kind = SlotKind.LECTURE;
      } else if (kindRaw === 'LAB') {
        kind = SlotKind.LAB;
      } else {
        errors.push({
          field: 'kind',
          code: 'INVALID_KIND',
          message: `kind '${kindRaw}' must be LECTURE (or THEORY) or LAB`,
        });
      }

      // 6. Partition and Section
      const rawPartition = (raw['partition'] || '').trim().toUpperCase();
      const rawSection = (raw['section'] || '').trim().toUpperCase();
      const rawSubGroup = (raw['sub_group'] || '').trim().toUpperCase();

      let sectionPartition: string | null = null;
      let sectionCode: string | null = null;
      let subGroup: SubGroup | null = null;
      let subGroupKey = 'ALL';

      if (rawPartition || rawSection) {
        if (!rawPartition || !rawSection) {
          errors.push({
            field: 'partition',
            code: 'INVALID_SECTION',
            message: 'Both partition and section must be provided if one is present',
          });
        } else {
          const validRegex = /^[A-Z0-9-]{1,20}$/;
          if (!validRegex.test(rawPartition)) {
            errors.push({
              field: 'partition',
              code: 'INVALID_PARTITION',
              message: `partition '${rawPartition}' must be 1-20 alphanumeric characters or hyphens`,
            });
          }
          if (!validRegex.test(rawSection)) {
            errors.push({
              field: 'section',
              code: 'INVALID_SECTION',
              message: `section '${rawSection}' must be 1-20 alphanumeric characters or hyphens`,
            });
          }
          sectionPartition = rawPartition;
          sectionCode = rawSection;
          subGroupKey = `${rawPartition}:${rawSection}`;
          if (rawPartition === 'LAB' && (rawSection === 'G1' || rawSection === 'G2')) {
            subGroup = rawSection as SubGroup;
          }
        }
      } else if (rawSubGroup) {
        if (kind === SlotKind.LECTURE) {
          errors.push({
            field: 'sub_group',
            code: 'INVALID_SUBGROUP',
            message: 'Lecture slots cannot have a sub-group',
          });
        } else if (rawSubGroup === 'G1') {
          subGroup = SubGroup.G1;
          subGroupKey = 'G1';
          sectionPartition = 'LAB';
          sectionCode = 'G1';
        } else if (rawSubGroup === 'G2') {
          subGroup = SubGroup.G2;
          subGroupKey = 'G2';
          sectionPartition = 'LAB';
          sectionCode = 'G2';
        } else {
          errors.push({
            field: 'sub_group',
            code: 'INVALID_SUBGROUP',
            message: `sub_group '${rawSubGroup}' must be G1 or G2 for a lab`,
          });
        }
      }

      // 7. Subject Code (code or shortName)
      const subjectCode = (raw['subject_code'] || '').trim();
      if (!subjectCode) {
        errors.push({
          field: 'subject_code',
          code: 'REQUIRED',
          message: 'subject_code is required',
        });
      } else {
        subjectCodesSet.add(subjectCode);
      }
      const subjectName = (raw['subject_name'] || '').trim() || undefined;

      // 8. Teacher (email or initials/shortCode)
      const teacherRaw = (raw['teacher'] || raw['teacher_email'] || '').trim();
      let teacherKey = '';
      let isEmailTeacher = false;

      if (!teacherRaw) {
        errors.push({
          field: 'teacher',
          code: 'REQUIRED',
          message: 'teacher is required',
        });
      } else if (teacherRaw.includes('@')) {
        isEmailTeacher = true;
        const emailLower = teacherRaw.toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLower)) {
          errors.push({
            field: 'teacher',
            code: 'INVALID_EMAIL',
            message: 'teacher must be a valid email address',
          });
        } else {
          teacherEmailsSet.add(emailLower);
          teacherKey = emailLower;
        }
      } else {
        isEmailTeacher = false;
        const codeUpper = teacherRaw.toUpperCase();
        if (!/^[A-Z0-9]{1,10}$/i.test(codeUpper)) {
          errors.push({
            field: 'teacher',
            code: 'INVALID_TEACHER',
            message: `teacher initials '${teacherRaw}' must be 1-10 alphanumeric characters`,
          });
        } else {
          teacherShortCodesSet.add(codeUpper);
          teacherKey = codeUpper;
        }
      }

      // 9. Room
      const roomRaw = (raw['room'] || raw['room_label'] || '').trim();
      let room: string | null = null;
      if (roomRaw) {
        if (roomRaw.length > 20) {
          errors.push({
            field: 'room',
            code: 'INVALID_ROOM',
            message: 'Room label must not exceed 20 characters',
          });
        } else {
          room = roomRaw;
        }
      }

      // 10. Effective From (row-level or job metadata)
      const effFromRaw = (raw['effective_from'] || metadata?.effectiveFrom || '').trim();
      const effectiveFrom = parseDate(effFromRaw);
      if (!effectiveFrom) {
        errors.push({
          field: 'effective_from',
          code: 'INVALID_DATE',
          message: `effective_from '${effFromRaw}' must be a valid date (YYYY-MM-DD or DD-MM-YYYY)`,
        });
      }

      // 11. Effective To (Optional, row-level or job metadata)
      const effToRaw = (raw['effective_to'] || metadata?.effectiveTo || '').trim();
      let effectiveTo: string | null = null;
      if (effToRaw) {
        effectiveTo = parseDate(effToRaw);
        if (!effectiveTo) {
          errors.push({
            field: 'effective_to',
            code: 'INVALID_DATE',
            message: `effective_to '${effToRaw}' must be a valid date (YYYY-MM-DD or DD-MM-YYYY)`,
          });
        } else if (effectiveFrom && effectiveTo < effectiveFrom) {
          errors.push({
            field: 'effective_to',
            code: 'DATE_ORDER',
            message: 'effective_to cannot be earlier than effective_from',
          });
        }
      }

      // 12. Lunch After Period (Optional, default 4, row-level or job metadata)
      const lunchAfterRaw = (
        raw['lunch_after_period'] ||
        (metadata?.lunchAfterPeriod ? String(metadata.lunchAfterPeriod) : '') ||
        '4'
      ).trim();
      let lunchAfterPeriod = 4;
      if (lunchAfterRaw) {
        const lap = parseInt(lunchAfterRaw, 10);
        if (isNaN(lap) || lap < 1) {
          errors.push({
            field: 'lunch_after_period',
            code: 'INVALID_LUNCH_AFTER_PERIOD',
            message: 'lunch_after_period must be a positive integer',
          });
        } else {
          lunchAfterPeriod = lap;
        }
      }

      rowResults.push({
        rowNumber: r.rowNumber,
        raw,
        errors,
        parsed: {
          batchCode,
          dayOfWeek,
          periodNumber: isNaN(periodNumber) ? null : periodNumber,
          durationPeriods,
          subjectCode,
          subjectDepartmentCode: (raw['subject_department_code'] || '').trim() || undefined,
          subjectName,
          teacherRaw,
          teacherKey,
          isEmailTeacher,
          kind,
          subGroup,
          subGroupKey,
          sectionPartition,
          sectionCode,
          room,
          effectiveFrom,
          effectiveTo,
          lunchAfterPeriod,
        },
      });
    }

    // Bulk resolve external lookups
    const [batchMap, teacherMap, subjectMap, settings] = await Promise.all([
      this.resolveBatches(actor, Array.from(batchCodesSet)),
      this.resolveTeachers(actor, Array.from(teacherEmailsSet), Array.from(teacherShortCodesSet)),
      this.resolveSubjects(Array.from(subjectCodesSet)),
      this.daySettingsService.getSettingsConfig(),
    ]);

    const groupIdsToFetch = Array.from(
      new Set(
        Array.from(batchMap.values())
          .map((b) => b.batchGroupId)
          .filter(Boolean) as string[],
      ),
    );

    const groupSubjects =
      groupIdsToFetch.length > 0
        ? await this.prisma.groupSubject.findMany({
            where: { batchGroupId: { in: groupIdsToFetch } },
            select: { batchGroupId: true, subjectId: true },
          })
        : [];

    const allowedGroupSubjectsMap = new Map<string, Set<string>>();
    for (const gs of groupSubjects) {
      if (!allowedGroupSubjectsMap.has(gs.batchGroupId)) {
        allowedGroupSubjectsMap.set(gs.batchGroupId, new Set());
      }
      allowedGroupSubjectsMap.get(gs.batchGroupId)!.add(gs.subjectId);
    }

    // Attach resolved entities & validate bell schedule
    for (const r of rowResults) {
      const p = r.parsed;

      // Check Batch
      const batch = batchMap.get(p.batchCode.toLowerCase());
      if (p.batchCode) {
        if (!batch) {
          r.errors.push({
            field: 'batch_code',
            code: 'NOT_FOUND',
            message: `Batch '${p.batchCode}' not found or inactive`,
          });
        }
      }

      // Check Teacher
      const teacher = teacherMap.get(p.teacherKey);
      if (p.teacherRaw) {
        if (!teacher) {
          r.errors.push({
            field: 'teacher',
            code: 'NOT_FOUND',
            message: `Teacher '${p.teacherRaw}' not found or inactive`,
          });
        }
      }

      // Check Subject
      const resolvedSub = subjectMap.get(p.subjectCode.toLowerCase());
      if (p.subjectCode) {
        if (!resolvedSub) {
          r.errors.push({
            field: 'subject_code',
            code: 'NOT_FOUND',
            message: `Subject with code or short name '${p.subjectCode}' not found or inactive`,
          });
        } else if (resolvedSub.ambiguous) {
          r.errors.push({
            field: 'subject_code',
            code: 'AMBIGUOUS',
            message: `Ambiguous subject short name '${p.subjectCode}' matches multiple subjects`,
          });
        } else if (p.subjectDepartmentCode && resolvedSub.departmentCode) {
          if (resolvedSub.departmentCode.toUpperCase() !== p.subjectDepartmentCode.toUpperCase()) {
            r.errors.push({
              field: 'subject_department_code',
              code: 'MISMATCH',
              message: `subject_department_code '${p.subjectDepartmentCode}' does not match subject's department '${resolvedSub.departmentCode}'`,
            });
          }
        }
      }

      // Check GroupSubject restriction if batch has a batchGroupId
      if (batch && batch.batchGroupId && resolvedSub && !resolvedSub.ambiguous) {
        const allowed = allowedGroupSubjectsMap.get(batch.batchGroupId);
        if (!allowed || !allowed.has(resolvedSub.id)) {
          r.errors.push({
            field: 'subject_code',
            code: 'SUBJECT_NOT_IN_GROUP',
            message: `Subject '${p.subjectCode}' is not in the subject list for batch group '${batch.batchGroupName || 'group'}'`,
          });
        }
      }

      // If batch and period valid, check settings and bounds
      if (batch && p.periodNumber !== null) {
        if (p.lunchAfterPeriod >= settings.lecturesPerDay) {
          r.errors.push({
            field: 'lunch_after_period',
            code: 'INVALID_LUNCH_AFTER_PERIOD',
            message: `lunch_after_period must be between 1 and ${settings.lecturesPerDay - 1}`,
          });
        }

        const maxPeriods = settings.lecturesPerDay;
        if (p.periodNumber > maxPeriods) {
          r.errors.push({
            field: 'period',
            code: 'EXCEEDS_SCHEDULE',
            message: `period P${p.periodNumber} exceeds maximum periods (${maxPeriods})`,
          });
        } else if (p.periodNumber + p.durationPeriods - 1 > maxPeriods) {
          r.errors.push({
            field: 'periods',
            code: 'EXCEEDS_SCHEDULE',
            message: `period P${p.periodNumber} with duration ${p.durationPeriods} exceeds schedule max (${maxPeriods})`,
          });
        }

        // Lunch break boundary check
        if (p.durationPeriods > 1 && p.periodNumber <= maxPeriods) {
          for (let per = p.periodNumber; per < p.periodNumber + p.durationPeriods - 1; per++) {
            if (per === p.lunchAfterPeriod) {
              r.errors.push({
                field: 'period',
                code: 'LUNCH_CONFLICT',
                message: `Slot cannot span across lunch break (lunch is after period ${per})`,
              });
              break;
            }
          }
        }

        // Short breaks boundary check (only LAB slots cannot span across short breaks)
        if (p.durationPeriods > 1 && p.periodNumber <= maxPeriods && p.kind === SlotKind.LAB) {
          const shortBreaks = settings.shortBreaks || [];
          for (let per = p.periodNumber; per < p.periodNumber + p.durationPeriods - 1; per++) {
            const hitBreak =
              shortBreaks.some((b) => b.afterPeriod === per) ||
              (settings.breakAfterPeriod && settings.breakAfterPeriod === per);
            if (hitBreak) {
              r.errors.push({
                field: 'period',
                code: 'BREAK_CONFLICT',
                message: `Slot cannot span across short break (short break is after period ${per})`,
              });
              break;
            }
          }
        }
      }
    }

    // In-file Intra-Batch Collision Check (E1 to E3 rules)
    const batchDayMap = new Map<string, typeof rowResults>();
    for (const r of rowResults) {
      if (r.parsed.batchCode && r.parsed.dayOfWeek !== null && r.parsed.periodNumber !== null) {
        const key = `${r.parsed.batchCode.toLowerCase()}#${r.parsed.dayOfWeek}`;
        if (!batchDayMap.has(key)) batchDayMap.set(key, []);
        batchDayMap.get(key)!.push(r);
      }
    }

    for (const [, rows] of batchDayMap.entries()) {
      for (let i = 0; i < rows.length; i++) {
        for (let j = i + 1; j < rows.length; j++) {
          const r1 = rows[i];
          const r2 = rows[j];
          const p1 = r1.parsed.periodNumber!;
          const d1 = r1.parsed.durationPeriods;
          const p2 = r2.parsed.periodNumber!;
          const d2 = r2.parsed.durationPeriods;

          // Check period overlap
          const overlap = p1 < p2 + d2 && p2 < p1 + d1;
          if (overlap) {
            const isR1Whole = !r1.parsed.sectionPartition && r1.parsed.subGroupKey === 'ALL';
            const isR2Whole = !r2.parsed.sectionPartition && r2.parsed.subGroupKey === 'ALL';

            if (isR1Whole || isR2Whole) {
              r1.errors.push({
                field: 'period',
                code: 'BATCH_CONFLICT',
                message: `Intra-batch collision: Period P${p1} (${r1.parsed.subGroupKey}) conflicts with whole-batch slot in row ${r2.rowNumber} at P${p2}`,
              });
              r2.errors.push({
                field: 'period',
                code: 'BATCH_CONFLICT',
                message: `Intra-batch collision: Period P${p2} (${r2.parsed.subGroupKey}) conflicts with row ${r1.rowNumber} at P${p1}`,
              });
            } else {
              const part1 =
                r1.parsed.sectionPartition ||
                (r1.parsed.subGroupKey.includes(':') ? r1.parsed.subGroupKey.split(':')[0] : 'LAB');
              const code1 =
                r1.parsed.sectionCode ||
                (r1.parsed.subGroupKey.includes(':') ? r1.parsed.subGroupKey.split(':')[1] : r1.parsed.subGroupKey);

              const part2 =
                r2.parsed.sectionPartition ||
                (r2.parsed.subGroupKey.includes(':') ? r2.parsed.subGroupKey.split(':')[0] : 'LAB');
              const code2 =
                r2.parsed.sectionCode ||
                (r2.parsed.subGroupKey.includes(':') ? r2.parsed.subGroupKey.split(':')[1] : r2.parsed.subGroupKey);

              if (part1 !== part2) {
                r1.errors.push({
                  field: 'partition',
                  code: 'PARTITION_MISMATCH',
                  message: `Partition mismatch: Period P${p1} has partition '${part1}' but row ${r2.rowNumber} at P${p2} has partition '${part2}'. A period may be split by only one partition`,
                });
                r2.errors.push({
                  field: 'partition',
                  code: 'PARTITION_MISMATCH',
                  message: `Partition mismatch: Period P${p2} has partition '${part2}' but row ${r1.rowNumber} at P${p1} has partition '${part1}'. A period may be split by only one partition`,
                });
              } else if (code1 === code2) {
                r1.errors.push({
                  field: 'section',
                  code: 'DUPLICATE_SECTION',
                  message: `Duplicate section assignment: Period P${p1} already assigned to section '${part1}:${code1}' in row ${r2.rowNumber}`,
                });
                r2.errors.push({
                  field: 'section',
                  code: 'DUPLICATE_SECTION',
                  message: `Duplicate section assignment: Period P${p2} already assigned to section '${part2}:${code2}' in row ${r1.rowNumber}`,
                });
              }
              // Else: part1 === part2 && code1 !== code2 -> Allowed!
            }
          }
        }
      }
    }

    // In-file Teacher Collision Check (grouped by teacherId + dayOfWeek)
    const teacherDayMap = new Map<string, typeof rowResults>();
    for (const r of rowResults) {
      const teacher = teacherMap.get(r.parsed.teacherKey);
      if (
        teacher &&
        r.parsed.dayOfWeek !== null &&
        r.parsed.periodNumber !== null &&
        batchMap.has(r.parsed.batchCode.toLowerCase())
      ) {
        const key = `${teacher.id}#${r.parsed.dayOfWeek}`;
        if (!teacherDayMap.has(key)) teacherDayMap.set(key, []);
        teacherDayMap.get(key)!.push(r);
      }
    }

    for (const [, rows] of teacherDayMap.entries()) {
      for (let i = 0; i < rows.length; i++) {
        for (let j = i + 1; j < rows.length; j++) {
          const r1 = rows[i];
          const r2 = rows[j];

          const t1Start = calculatePeriodTimes(r1.parsed.periodNumber!, settings, r1.parsed.lunchAfterPeriod);
          const t1End = calculatePeriodTimes(
            r1.parsed.periodNumber! + r1.parsed.durationPeriods - 1,
            settings,
            r1.parsed.lunchAfterPeriod,
          );
          const t2Start = calculatePeriodTimes(r2.parsed.periodNumber!, settings, r2.parsed.lunchAfterPeriod);
          const t2End = calculatePeriodTimes(
            r2.parsed.periodNumber! + r2.parsed.durationPeriods - 1,
            settings,
            r2.parsed.lunchAfterPeriod,
          );

          const start1 = timeToMinutes(t1Start.startTime);
          const end1 = timeToMinutes(t1End.endTime);
          const start2 = timeToMinutes(t2Start.startTime);
          const end2 = timeToMinutes(t2End.endTime);

          if (start1 < end2 && start2 < end1) {
            const teacher = teacherMap.get(r1.parsed.teacherKey);
            const teacherName = teacher?.name || r1.parsed.teacherRaw;
            r1.errors.push({
              field: 'teacher',
              code: 'TEACHER_CONFLICT',
              message: `Teacher collision: ${teacherName} is assigned to row ${r2.rowNumber} (batch ${r2.parsed.batchCode}) at overlapping time (${t2Start.startTime}-${t2End.endTime})`,
            });
            r2.errors.push({
              field: 'teacher',
              code: 'TEACHER_CONFLICT',
              message: `Teacher collision: ${teacherName} is assigned to row ${r1.rowNumber} (batch ${r1.parsed.batchCode}) at overlapping time (${t1Start.startTime}-${t1End.endTime})`,
            });
          }
        }
      }
    }

    // External Teacher Collision Check (against active timetable slots of OTHER batches)
    const validTeacherIds = Array.from(new Set(Array.from(teacherMap.values()).map((t) => t.id)));
    const validDays = Array.from(
      new Set(rowResults.map((r) => r.parsed.dayOfWeek).filter((d): d is number => d !== null)),
    );
    const fileBatchIds = Array.from(batchMap.values()).map((b) => b.id);

    if (validTeacherIds.length > 0 && validDays.length > 0) {
      const activeSlots = await this.prisma.timetableSlot.findMany({
        where: {
          teacherId: { in: validTeacherIds },
          dayOfWeek: { in: validDays },
          timetable: {
            status: PrismaTimetableStatus.ACTIVE,
            batchId: { notIn: fileBatchIds },
          },
        },
        include: {
          timetable: true,
        },
      });

      for (const r of rowResults) {
        if (
          !r.parsed.teacherKey ||
          r.parsed.dayOfWeek === null ||
          r.parsed.periodNumber === null ||
          !r.parsed.effectiveFrom
        ) {
          continue;
        }

        const teacher = teacherMap.get(r.parsed.teacherKey);
        const batch = batchMap.get(r.parsed.batchCode.toLowerCase());
        if (!teacher || !batch) continue;

        const rStartTimes = calculatePeriodTimes(r.parsed.periodNumber, settings, r.parsed.lunchAfterPeriod);
        const rEndTimes = calculatePeriodTimes(
          r.parsed.periodNumber + r.parsed.durationPeriods - 1,
          settings,
          r.parsed.lunchAfterPeriod,
        );

        const startMin = timeToMinutes(rStartTimes.startTime);
        const endMin = timeToMinutes(rEndTimes.endTime);

        const rEffFrom = new Date(`${r.parsed.effectiveFrom}T00:00:00.000Z`);

        for (const ex of activeSlots) {
          if (ex.teacherId !== teacher.id || ex.dayOfWeek !== r.parsed.dayOfWeek) continue;

          // Check date overlap
          const exFrom = ex.timetable.effectiveFrom;
          const exTo = ex.timetable.effectiveTo;
          const datesOverlap = exFrom <= rEffFrom && (exTo === null || exTo >= rEffFrom);

          if (!datesOverlap) continue;

          // Compute existing slot clock time
          const exLunch = (ex.timetable as any).lunchAfterPeriod || 4;
          const exBpStart = calculatePeriodTimes(ex.periodNumber, settings, exLunch);
          const exBpEnd = calculatePeriodTimes(ex.periodNumber + ex.durationPeriods - 1, settings, exLunch);

          const exStartMin = timeToMinutes(exBpStart.startTime);
          const exEndMin = timeToMinutes(exBpEnd.endTime);

          if (startMin < exEndMin && exStartMin < endMin) {
            r.errors.push({
              field: 'teacher',
              code: 'TEACHER_CONFLICT',
              message: `Teacher collision: ${teacher.name} already has an active slot at P${ex.periodNumber} (${exBpStart.startTime}-${exBpEnd.endTime}) for batch ${ex.timetable.batchCode}`,
            });
            break;
          }
        }
      }
    }

    // Construct final ValidatedRowResults
    return rowResults.map((r) => {
      const p = r.parsed;
      const batch = batchMap.get(p.batchCode.toLowerCase());
      const teacher = teacherMap.get(p.teacherKey);
      const subject = subjectMap.get(p.subjectCode.toLowerCase());

      const isValid = r.errors.length === 0;

      let normalized: TimetableImportRowFields | null = null;
      if (
        batch &&
        teacher &&
        subject &&
        !subject.ambiguous &&
        p.dayOfWeek !== null &&
        p.periodNumber !== null &&
        p.kind !== null &&
        p.effectiveFrom !== null
      ) {
        normalized = {
          batchCode: batch.code,
          batchId: batch.id,
          batchGroup: batch.batchGroup || BatchGroup.GROUP_1,
          batchGroupId: (batch as any).batchGroupId,
          dayOfWeek: p.dayOfWeek,
          periodNumber: p.periodNumber,
          durationPeriods: p.durationPeriods,
          periods: p.durationPeriods,
          subjectCode: subject.code,
          subjectName: subject.name,
          subjectDepartmentCode: (p as any).subjectDepartmentCode,
          subjectId: subject.id,
          teacherEmail: teacher.email,
          teacherShortCode: teacher.shortCode || undefined,
          teacher: teacher.shortCode || teacher.email,
          teacherId: teacher.id,
          teacherName: teacher.name,
          kind: p.kind,
          subGroup: p.subGroup,
          subGroupKey: p.subGroupKey,
          partition: p.sectionPartition,
          section: p.sectionCode,
          sectionPartition: p.sectionPartition,
          sectionCode: p.sectionCode,
          room: p.room || null,
          roomLabel: p.room || null,
          effectiveFrom: p.effectiveFrom,
          effectiveTo: p.effectiveTo || null,
          lunchAfterPeriod: p.lunchAfterPeriod,
        };
      }

      return {
        rowNumber: r.rowNumber,
        raw: r.raw,
        normalized,
        status: isValid ? ImportRowStatus.VALID : ImportRowStatus.ERROR,
        plannedAction: isValid ? ImportPlannedAction.INSERT : null,
        errors: r.errors,
      };
    });
  }

  private async resolveBatches(
    actor: ActorContext,
    codes: string[],
  ): Promise<
    Map<
      string,
      {
        id: string;
        code: string;
        batchGroup: BatchGroup | null;
        batchGroupId?: string | null;
        batchGroupName?: string | null;
      }
    >
  > {
    const map = new Map<
      string,
      {
        id: string;
        code: string;
        batchGroup: BatchGroup | null;
        batchGroupId?: string | null;
        batchGroupName?: string | null;
      }
    >();
    if (codes.length === 0) return map;

    try {
      const res: LookupBatchesByCodesResponse = await firstValueFrom(
        this.userClient
          .send(USER_ADMIN_PATTERNS.LOOKUP.BATCHES_BY_CODES, { actor, codes })
          .pipe(timeout(6000)),
      );

      if (res?.batches) {
        for (const b of res.batches) {
          if (b.status === BatchStatus.ACTIVE) {
            map.set(b.code.toLowerCase(), {
              id: b.id,
              code: b.code,
              batchGroup: b.batchGroup,
              batchGroupId: b.batchGroupId,
              batchGroupName: b.batchGroupName,
            });
          }
        }
      }
    } catch (err: any) {
      this.logger.error(`Failed to lookup batches by codes: ${err.message}`, err.stack);
    }

    return map;
  }

  private async resolveTeachers(
    actor: ActorContext,
    emails: string[],
    shortCodes: string[],
  ): Promise<Map<string, { id: string; name: string; email: string; shortCode?: string | null }>> {
    const map = new Map<string, { id: string; name: string; email: string; shortCode?: string | null }>();

    // 1. Resolve by emails
    if (emails.length > 0) {
      try {
        const res: LookupTeachersByEmailsResponse = await firstValueFrom(
          this.userClient
            .send(USER_ADMIN_PATTERNS.LOOKUP.TEACHERS_BY_EMAILS, { actor, emails })
            .pipe(timeout(6000)),
        );

        if (res?.teachers) {
          for (const t of res.teachers) {
            if (t.status === UserStatus.ACTIVE) {
              const item = {
                id: t.id,
                name: t.name,
                email: t.email,
                shortCode: (t as any).shortCode || null,
              };
              map.set(t.email.toLowerCase(), item);
              if (item.shortCode) {
                map.set(item.shortCode.toUpperCase(), item);
              }
            }
          }
        }
      } catch (err: any) {
        this.logger.error(`Failed to lookup teachers by emails: ${err.message}`, err.stack);
      }
    }

    // 2. Resolve by shortCodes
    if (shortCodes.length > 0) {
      try {
        const res: CatalogTeachersByShortCodesResponse = await firstValueFrom(
          this.userClient
            .send(USER_CATALOG_PATTERNS.TEACHERS.BY_SHORT_CODES, { actor, shortCodes })
            .pipe(timeout(6000)),
        );

        if (res?.teachers) {
          for (const t of res.teachers) {
            if (t.shortCode) {
              const item = {
                id: t.id,
                name: t.name,
                email: t.email || '',
                shortCode: t.shortCode,
              };
              map.set(t.shortCode.toUpperCase(), item);
              if (item.email) {
                map.set(item.email.toLowerCase(), item);
              }
            }
          }
        }
      } catch (err: any) {
        this.logger.error(`Failed to lookup teachers by short codes: ${err.message}`, err.stack);
      }
    }

    return map;
  }

  private async resolveSubjects(
    codesOrShortNames: string[],
  ): Promise<
    Map<
      string,
      {
        id: string;
        code: string;
        name: string;
        shortName?: string | null;
        departmentCode?: string;
        ambiguous?: boolean;
      }
    >
  > {
    const map = new Map<
      string,
      {
        id: string;
        code: string;
        name: string;
        shortName?: string | null;
        departmentCode?: string;
        ambiguous?: boolean;
      }
    >();
    if (codesOrShortNames.length === 0) return map;

    const subjects = await this.prisma.subject.findMany({
      where: {
        OR: [
          { code: { in: codesOrShortNames, mode: 'insensitive' } },
          { shortName: { in: codesOrShortNames, mode: 'insensitive' } },
        ],
        active: true,
      },
    });

    for (const rawInput of codesOrShortNames) {
      const inputLower = rawInput.toLowerCase();
      // 1. Exact match on code
      const exactCode = subjects.find((s) => s.code.toLowerCase() === inputLower);
      if (exactCode) {
        map.set(inputLower, {
          id: exactCode.id,
          code: exactCode.code,
          name: exactCode.name,
          shortName: exactCode.shortName,
          departmentCode: exactCode.departmentCode || undefined,
        });
        continue;
      }

      // 2. Fallback to shortName
      const shortMatches = subjects.filter(
        (s) => s.shortName && s.shortName.toLowerCase() === inputLower,
      );
      if (shortMatches.length === 1) {
        const single = shortMatches[0];
        map.set(inputLower, {
          id: single.id,
          code: single.code,
          name: single.name,
          shortName: single.shortName,
          departmentCode: single.departmentCode || undefined,
        });
      } else if (shortMatches.length > 1) {
        map.set(inputLower, {
          id: '',
          code: rawInput,
          name: '',
          ambiguous: true,
        });
      }
    }

    return map;
  }
}
