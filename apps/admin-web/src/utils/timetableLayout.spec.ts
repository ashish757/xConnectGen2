import { describe, it, expect } from 'vitest';
import {
  getSubjectColor,
  getLunchBreakAfterPeriod,
  buildWeeklyGridMatrix,
  findIntraTimetableConflicts,
  DAYS_OF_WEEK,
} from './timetableLayout';
import {
  BatchGroup,
  DayOfWeek,
  SlotKind,
  SubGroup,
  type TimetableSlotResponse,
} from '@xconnect/contracts';

describe('timetableLayout pure functions', () => {
  it('generates consistent color scheme for same subject code', () => {
    const c1 = getSubjectColor('CS101');
    const c2 = getSubjectColor('CS101');
    const c3 = getSubjectColor('MA102');

    expect(c1).toEqual(c2);
    expect(c1.bg).toBeDefined();
    expect(c1.text).toBeDefined();
    expect(c1.border).toBeDefined();
    expect(c1.badge).toBeDefined();
    expect(c1.pattern).toBeDefined();
    // Default fallback when empty
    expect(getSubjectColor('')).toBeDefined();
  });

  it('determines lunch break period correctly by batch group', () => {
    expect(getLunchBreakAfterPeriod(BatchGroup.GROUP_1)).toBe(4);
    expect(getLunchBreakAfterPeriod(BatchGroup.GROUP_2)).toBe(5);
    expect(getLunchBreakAfterPeriod(null)).toBe(4);
  });

  it('builds a complete weekly grid matrix with multi-period and split-lab slots', () => {
    const mockSlots: TimetableSlotResponse[] = [
      {
        id: 'slot-1',
        timetableId: 'tt-1',
        dayOfWeek: DayOfWeek.MONDAY,
        periodNumber: 1,
        durationPeriods: 2,
        slotKind: SlotKind.THEORY,
        subGroup: null,
        subjectId: 'sub-1',
        teacherId: 'tch-1',
        room: 'LT-1',
        subject: { id: 'sub-1', code: 'CS101', name: 'Intro to CS' } as any,
        teacher: { id: 'tch-1', name: 'Prof. Smith' } as any,
      },
      {
        id: 'slot-2',
        timetableId: 'tt-1',
        dayOfWeek: DayOfWeek.TUESDAY,
        periodNumber: 3,
        durationPeriods: 1,
        slotKind: SlotKind.LAB,
        subGroup: SubGroup.G1,
        subjectId: 'sub-2',
        teacherId: 'tch-1',
        room: 'Lab-A',
        subject: { id: 'sub-2', code: 'CS102', name: 'Data Structures Lab' } as any,
      },
      {
        id: 'slot-3',
        timetableId: 'tt-1',
        dayOfWeek: DayOfWeek.TUESDAY,
        periodNumber: 3,
        durationPeriods: 1,
        slotKind: SlotKind.LAB,
        subGroup: SubGroup.G2,
        subjectId: 'sub-3',
        teacherId: 'tch-2',
        room: 'Lab-B',
        subject: { id: 'sub-3', code: 'EC101', name: 'Digital Logic Lab' } as any,
      },
    ];

    const matrix = buildWeeklyGridMatrix(mockSlots, BatchGroup.GROUP_1, 8);

    // Monday Period 1 (Start)
    const monP1 = matrix[DayOfWeek.MONDAY][1];
    expect(monP1.slots.length).toBe(1);
    expect(monP1.slots[0].slot.id).toBe('slot-1');
    expect(monP1.slots[0].isMultiPeriodContinuation).toBe(false);

    // Monday Period 2 (Continuation)
    const monP2 = matrix[DayOfWeek.MONDAY][2];
    expect(monP2.slots.length).toBe(1);
    expect(monP2.slots[0].slot.id).toBe('slot-1');
    expect(monP2.slots[0].isMultiPeriodContinuation).toBe(true);

    // Tuesday Period 3 (Split Lab: G1 and G2)
    const tueP3 = matrix[DayOfWeek.TUESDAY][3];
    expect(tueP3.slots.length).toBe(2);
    expect(tueP3.slots.map((s) => s.slot.subGroup)).toEqual([SubGroup.G1, SubGroup.G2]);

    // Check lunch marker for Group 1 (After Period 4)
    expect(matrix[DayOfWeek.MONDAY][4].isLunchBreakAfter).toBe(true);
    expect(matrix[DayOfWeek.MONDAY][3].isLunchBreakAfter).toBe(false);
  });

  it('detects lunch break crossing and period collision conflicts', () => {
    const invalidSlots: TimetableSlotResponse[] = [
      // Crossing lunch break (P4 to P5 in Group 1)
      {
        id: 'bad-slot-1',
        timetableId: 'tt-1',
        dayOfWeek: DayOfWeek.MONDAY,
        periodNumber: 4,
        durationPeriods: 2,
        slotKind: SlotKind.THEORY,
        subGroup: null,
        subjectId: 'sub-1',
        teacherId: 'tch-1',
      },
      // Collision on Wed P2
      {
        id: 'col-slot-1',
        timetableId: 'tt-1',
        dayOfWeek: DayOfWeek.WEDNESDAY,
        periodNumber: 2,
        durationPeriods: 1,
        slotKind: SlotKind.THEORY,
        subGroup: null,
        subjectId: 'sub-1',
        teacherId: 'tch-1',
      },
      {
        id: 'col-slot-2',
        timetableId: 'tt-1',
        dayOfWeek: DayOfWeek.WEDNESDAY,
        periodNumber: 2,
        durationPeriods: 1,
        slotKind: SlotKind.THEORY,
        subGroup: null,
        subjectId: 'sub-2',
        teacherId: 'tch-2',
      },
    ];

    const conflicts = findIntraTimetableConflicts(invalidSlots, BatchGroup.GROUP_1);
    expect(conflicts.length).toBe(2);
    expect(conflicts.some((c) => c.message.includes('crosses lunch break'))).toBe(true);
    expect(conflicts.some((c) => c.message.includes('Overlapping slot conflict'))).toBe(true);
  });
});
