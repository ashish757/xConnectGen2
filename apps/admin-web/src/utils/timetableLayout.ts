import {
  BatchGroup,
  type TimetableSlotResponse,
} from '@xconnect/contracts';

export interface SubjectColor {
  bg: string;
  text: string;
  border: string;
  badge: string;
  pattern: string;
}

// Accessible, distinct, pleasant pastel/accent palette
const PALETTES: SubjectColor[] = [
  {
    bg: 'bg-indigo-950/40',
    text: 'text-indigo-200',
    border: 'border-indigo-600/40',
    badge: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30',
    pattern: 'border-l-4 border-l-indigo-500',
  },
  {
    bg: 'bg-emerald-950/40',
    text: 'text-emerald-200',
    border: 'border-emerald-600/40',
    badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
    pattern: 'border-l-4 border-l-emerald-500',
  },
  {
    bg: 'bg-amber-950/40',
    text: 'text-amber-200',
    border: 'border-amber-600/40',
    badge: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
    pattern: 'border-l-4 border-l-amber-500',
  },
  {
    bg: 'bg-rose-950/40',
    text: 'text-rose-200',
    border: 'border-rose-600/40',
    badge: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
    pattern: 'border-l-4 border-l-rose-500',
  },
  {
    bg: 'bg-cyan-950/40',
    text: 'text-cyan-200',
    border: 'border-cyan-600/40',
    badge: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
    pattern: 'border-l-4 border-l-cyan-500',
  },
  {
    bg: 'bg-purple-950/40',
    text: 'text-purple-200',
    border: 'border-purple-600/40',
    badge: 'bg-purple-500/20 text-purple-300 border-purple-500/30',
    pattern: 'border-l-4 border-l-purple-500',
  },
  {
    bg: 'bg-blue-950/40',
    text: 'text-blue-200',
    border: 'border-blue-600/40',
    badge: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
    pattern: 'border-l-4 border-l-blue-500',
  },
  {
    bg: 'bg-teal-950/40',
    text: 'text-teal-200',
    border: 'border-teal-600/40',
    badge: 'bg-teal-500/20 text-teal-300 border-teal-500/30',
    pattern: 'border-l-4 border-l-teal-500',
  },
  {
    bg: 'bg-violet-950/40',
    text: 'text-violet-200',
    border: 'border-violet-600/40',
    badge: 'bg-violet-500/20 text-violet-300 border-violet-500/30',
    pattern: 'border-l-4 border-l-violet-500',
  },
  {
    bg: 'bg-fuchsia-950/40',
    text: 'text-fuchsia-200',
    border: 'border-fuchsia-600/40',
    badge: 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-500/30',
    pattern: 'border-l-4 border-l-fuchsia-500',
  },
];

/**
 * Derives a stable color palette based on a hash of the subject code.
 */
export function getSubjectColor(code: string = ''): SubjectColor {
  if (!code) return PALETTES[0];
  let hash = 0;
  for (let i = 0; i < code.length; i++) {
    hash = code.charCodeAt(i) + ((hash << 5) - hash);
  }
  const index = Math.abs(hash) % PALETTES.length;
  return PALETTES[index];
}

export const DAYS_OF_WEEK: number[] = [1, 2, 3, 4, 5];
export const ALL_DAYS_OF_WEEK: number[] = [1, 2, 3, 4, 5, 6];

export const DAY_LABELS: Record<number, string> = {
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
};

/**
 * Returns the period number after which lunch break occurs for the batch group.
 */
export function getLunchBreakAfterPeriod(
  batchGroup?: string | BatchGroup | null,
  customLunchAfter?: number,
): number {
  if (customLunchAfter !== undefined && customLunchAfter > 0) {
    return customLunchAfter;
  }
  if (batchGroup === BatchGroup.GROUP_2 || batchGroup === 'Group 2') {
    return 5;
  }
  return 4; // Default fallback
}

export function getBatchGroupName(bg: any): string {
  if (!bg) return '';
  if (typeof bg === 'object' && bg !== null) return bg.name || '';
  return String(bg);
}

export interface GridCellSlotInfo {
  slot: TimetableSlotResponse;
  isMultiPeriodContinuation?: boolean;
  continuationIndex?: number;
}

export interface GridCell {
  day: number;
  period: number;
  slots: GridCellSlotInfo[];
  isLunchBreakAfter?: boolean;
  shortBreakAfter?: { afterPeriod: number; durationMinutes: number; label?: string };
}

/**
 * Builds a structured weekly grid for Periods 1..periodsCount (default 8) across Mon-Sat (1..6).
 */
export function buildWeeklyGridMatrix(
  slots: TimetableSlotResponse[] = [],
  batchGroup: string | BatchGroup = BatchGroup.GROUP_1,
  periodsCount: number = 8,
  customLunchAfter?: number,
  shortBreaks?: Array<{ afterPeriod: number; durationMinutes: number; label?: string }>,
  days: number[] = ALL_DAYS_OF_WEEK,
): Record<number, Record<number, GridCell>> {
  const lunchAfter = getLunchBreakAfterPeriod(batchGroup, customLunchAfter);

  const grid: Record<number, Record<number, GridCell>> = {};

  for (const day of days) {
    grid[day] = {};
    for (let p = 1; p <= periodsCount; p++) {
      const matchingBreak = shortBreaks?.find((b) => b.afterPeriod === p);
      grid[day][p] = {
        day,
        period: p,
        slots: [],
        isLunchBreakAfter: p === lunchAfter,
        shortBreakAfter: matchingBreak,
      };
    }
  }

  for (const slot of slots) {
    const day = slot.dayOfWeek;
    if (!grid[day]) continue;

    const startP = slot.periodNumber;
    const duration = slot.durationPeriods || 1;

    for (let d = 0; d < duration; d++) {
      const currentP = startP + d;
      if (grid[day][currentP]) {
        grid[day][currentP].slots.push({
          slot,
          isMultiPeriodContinuation: d > 0,
          continuationIndex: d,
        });
      }
    }
  }

  return grid;
}

export interface ClientSlotConflict {
  slotId1: string;
  slotId2: string;
  day: number;
  period: number;
  message: string;
}

/**
 * Finds intra-timetable conflicts such as overlapping subgroups on the same period,
 * short break boundary crossing, or slots crossing the lunch boundary.
 */
export function findIntraTimetableConflicts(
  slots: TimetableSlotResponse[] = [],
  batchGroup: string | BatchGroup = BatchGroup.GROUP_1,
  customLunchAfter?: number,
  shortBreaks?: Array<{ afterPeriod: number; durationMinutes?: number; label?: string }>,
): ClientSlotConflict[] {
  const conflicts: ClientSlotConflict[] = [];
  const lunchAfter = getLunchBreakAfterPeriod(batchGroup, customLunchAfter);

  // Check lunch break & short break boundary crossing
  for (const slot of slots) {
    const startP = slot.periodNumber;
    const duration = slot.durationPeriods || 1;
    const endP = startP + duration - 1;

    if (startP <= lunchAfter && endP > lunchAfter) {
      conflicts.push({
        slotId1: slot.id,
        slotId2: slot.id,
        day: slot.dayOfWeek,
        period: slot.periodNumber,
        message: `Slot crosses lunch break after Period ${lunchAfter}`,
      });
    }

    if (slot.kind === 'LAB' && shortBreaks && shortBreaks.length > 0) {
      for (const b of shortBreaks) {
        if (startP <= b.afterPeriod && endP > b.afterPeriod) {
          conflicts.push({
            slotId1: slot.id,
            slotId2: slot.id,
            day: slot.dayOfWeek,
            period: slot.periodNumber,
            message: `Lab crosses short break after Period ${b.afterPeriod}`,
          });
        }
      }
    }
  }

  // Check period overlaps within the batch
  const periodOccupancy: Record<string, TimetableSlotResponse[]> = {};

  for (const slot of slots) {
    const duration = slot.durationPeriods || 1;
    for (let d = 0; d < duration; d++) {
      const p = slot.periodNumber + d;
      const key = `${slot.dayOfWeek}-${p}`;
      if (!periodOccupancy[key]) {
        periodOccupancy[key] = [];
      }
      periodOccupancy[key].push(slot);
    }
  }

  for (const [key, periodSlots] of Object.entries(periodOccupancy)) {
    if (periodSlots.length <= 1) continue;

    const [dayStr, pStr] = key.split('-');
    const day = parseInt(dayStr, 10);
    const period = parseInt(pStr, 10);

    for (let i = 0; i < periodSlots.length; i++) {
      for (let j = i + 1; j < periodSlots.length; j++) {
        const s1 = periodSlots[i];
        const s2 = periodSlots[j];

        const p1 = s1.sectionPartition || (s1.subGroup && (s1.subGroup as any) !== 'ALL' ? 'LAB' : null);
        const c1 = s1.sectionCode || (s1.subGroup && (s1.subGroup as any) !== 'ALL' ? String(s1.subGroup) : null);
        const p2 = s2.sectionPartition || (s2.subGroup && (s2.subGroup as any) !== 'ALL' ? 'LAB' : null);
        const c2 = s2.sectionCode || (s2.subGroup && (s2.subGroup as any) !== 'ALL' ? String(s2.subGroup) : null);

        const hasSec1 = Boolean(p1 && c1);
        const hasSec2 = Boolean(p2 && c2);

        if (!hasSec1 && !hasSec2) {
          // Rule b: Two whole-batch slots collision
          conflicts.push({
            slotId1: s1.id,
            slotId2: s2.id,
            day,
            period,
            message: `Overlapping slot conflict (whole-batch) between ${s1.subjectCode || 'Subject'} and ${s2.subjectCode || 'Subject'}`,
          });
        } else if (hasSec1 !== hasSec2) {
          // Rule b: Whole batch collides with section-specific slot
          conflicts.push({
            slotId1: s1.id,
            slotId2: s2.id,
            day,
            period,
            message: `Whole-batch slot (${(!hasSec1 ? s1.subjectCode : s2.subjectCode) || 'Subject'}) collides with section slot in the same period`,
          });
        } else {
          // Both have section
          if (p1 !== p2) {
            // Rule a: Only 1 partition may be active in the same period
            conflicts.push({
              slotId1: s1.id,
              slotId2: s2.id,
              day,
              period,
              message: `Partition mismatch conflict: partition ${p1} and ${p2} cannot coexist in Period ${period}`,
            });
          } else if (c1 === c2) {
            // Rule c: Same section cannot appear twice in the same period
            conflicts.push({
              slotId1: s1.id,
              slotId2: s2.id,
              day,
              period,
              message: `Duplicate section conflict: section ${c1} in partition ${p1} appears multiple times in Period ${period}`,
            });
          }
          // Rule d: Different sections of same partition can coexist! (No conflict)
        }
      }
    }
  }

  return conflicts;
}
