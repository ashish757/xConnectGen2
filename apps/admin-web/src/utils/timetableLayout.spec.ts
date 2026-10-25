import { describe, it, expect } from 'vitest';
import {
  getSubjectColor,
  getLunchBreakAfterPeriod,
  buildWeeklyGridMatrix,
  findIntraTimetableConflicts,
  DAY_LABELS,
} from './timetableLayout';
import {
  BatchGroup,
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
    expect(c1).not.toEqual(c3);
    expect(c1.bg).toBeDefined();
    expect(c1.text).toBeDefined();
    expect(c1.border).toBeDefined();
    expect(c1.badge).toBeDefined();
    expect(c1.pattern).toBeDefined();
    expect(getSubjectColor('')).toBeDefined();
  });

  it('determines lunch break period correctly by batch group', () => {
    expect(getLunchBreakAfterPeriod(BatchGroup.GROUP_1)).toBe(4);
    expect(getLunchBreakAfterPeriod(BatchGroup.GROUP_2)).toBe(5);
    expect(getLunchBreakAfterPeriod(null)).toBe(4);
  });

  it('provides Monday to Friday labels', () => {
    expect(DAY_LABELS[1]).toBe('Monday');
    expect(DAY_LABELS[5]).toBe('Friday');
  });

  it('builds a complete weekly grid matrix with multi-period and split-lab slots', () => {
    const mockSlots: TimetableSlotResponse[] = [
      {
        id: 'slot-1',
        timetableId: 'tt-1',
        dayOfWeek: 1, // Monday
        periodNumber: 1,
        durationPeriods: 2,
        kind: SlotKind.LECTURE,
        subGroup: null,
        subGroupKey: 'ALL',
        subjectId: 'sub-1',
        subjectCode: 'CS101',
        subjectName: 'Intro to CS',
        teacherId: 'tch-1',
        teacherName: 'Prof. Smith',
        room: 'LT-1',
        createdAt: '2026-08-01',
        updatedAt: '2026-08-01',
      },
      {
        id: 'slot-2',
        timetableId: 'tt-1',
        dayOfWeek: 2, // Tuesday
        periodNumber: 3,
        durationPeriods: 1,
        kind: SlotKind.LAB,
        subGroup: SubGroup.G1,
        subGroupKey: 'G1',
        subjectId: 'sub-2',
        subjectCode: 'CS102',
        subjectName: 'Data Structures Lab',
        teacherId: 'tch-1',
        teacherName: 'Prof. Smith',
        room: 'Lab-A',
        createdAt: '2026-08-01',
        updatedAt: '2026-08-01',
      },
      {
        id: 'slot-3',
        timetableId: 'tt-1',
        dayOfWeek: 2, // Tuesday
        periodNumber: 3,
        durationPeriods: 1,
        kind: SlotKind.LAB,
        subGroup: SubGroup.G2,
        subGroupKey: 'G2',
        subjectId: 'sub-3',
        subjectCode: 'EC101',
        subjectName: 'Digital Logic Lab',
        teacherId: 'tch-2',
        teacherName: 'Dr. Jones',
        room: 'Lab-B',
        createdAt: '2026-08-01',
        updatedAt: '2026-08-01',
      },
    ];

    const matrix = buildWeeklyGridMatrix(mockSlots, BatchGroup.GROUP_1, 8);

    // Monday Period 1 (Start)
    const monP1 = matrix[1][1];
    expect(monP1.slots.length).toBe(1);
    expect(monP1.slots[0].slot.id).toBe('slot-1');
    expect(monP1.slots[0].isMultiPeriodContinuation).toBe(false);

    // Monday Period 2 (Continuation)
    const monP2 = matrix[1][2];
    expect(monP2.slots.length).toBe(1);
    expect(monP2.slots[0].slot.id).toBe('slot-1');
    expect(monP2.slots[0].isMultiPeriodContinuation).toBe(true);

    // Tuesday Period 3 (Split Lab: G1 and G2)
    const tueP3 = matrix[2][3];
    expect(tueP3.slots.length).toBe(2);
    expect(tueP3.slots.map((s) => s.slot.subGroup)).toEqual([SubGroup.G1, SubGroup.G2]);

    // Check lunch marker for Group 1 (After Period 4)
    expect(matrix[1][4].isLunchBreakAfter).toBe(true);
    expect(matrix[1][3].isLunchBreakAfter).toBe(false);
  });

  it('detects lunch break crossing and period collision conflicts', () => {
    const invalidSlots: TimetableSlotResponse[] = [
      // Crossing lunch break (P4 to P5 in Group 1)
      {
        id: 'bad-slot-1',
        timetableId: 'tt-1',
        dayOfWeek: 1,
        periodNumber: 4,
        durationPeriods: 2,
        kind: SlotKind.LECTURE,
        subGroup: null,
        subGroupKey: 'ALL',
        subjectId: 'sub-1',
        subjectCode: 'CS101',
        subjectName: 'CS',
        teacherId: 'tch-1',
        teacherName: 'Smith',
        createdAt: '2026-08-01',
        updatedAt: '2026-08-01',
      },
      // Collision on Wed P2
      {
        id: 'col-slot-1',
        timetableId: 'tt-1',
        dayOfWeek: 3,
        periodNumber: 2,
        durationPeriods: 1,
        kind: SlotKind.LECTURE,
        subGroup: null,
        subGroupKey: 'ALL',
        subjectId: 'sub-1',
        subjectCode: 'CS101',
        subjectName: 'CS',
        teacherId: 'tch-1',
        teacherName: 'Smith',
        createdAt: '2026-08-01',
        updatedAt: '2026-08-01',
      },
      {
        id: 'col-slot-2',
        timetableId: 'tt-1',
        dayOfWeek: 3,
        periodNumber: 2,
        durationPeriods: 1,
        kind: SlotKind.LECTURE,
        subGroup: null,
        subGroupKey: 'ALL',
        subjectId: 'sub-2',
        subjectCode: 'CS102',
        subjectName: 'DS',
        teacherId: 'tch-2',
        teacherName: 'Jones',
        createdAt: '2026-08-01',
        updatedAt: '2026-08-01',
      },
    ];

    const conflicts = findIntraTimetableConflicts(invalidSlots, BatchGroup.GROUP_1);
    expect(conflicts.length).toBe(2);
    expect(conflicts.some((c) => c.message.includes('crosses lunch break'))).toBe(true);
    expect(conflicts.some((c) => c.message.includes('Overlapping slot conflict'))).toBe(true);
  });

  it('detects short break crossing conflicts', () => {
    const slots: TimetableSlotResponse[] = [
      {
        id: 'slot-cross-break',
        timetableId: 'tt-1',
        dayOfWeek: 1,
        periodNumber: 2,
        durationPeriods: 2, // Covers P2 and P3, but short break is after P2!
        kind: SlotKind.LAB,
        subGroup: null,
        subGroupKey: 'ALL',
        subjectId: 'sub-1',
        subjectCode: 'CS101',
        subjectName: 'CS',
        teacherId: 'tch-1',
        teacherName: 'Smith',
        createdAt: '2026-08-01',
        updatedAt: '2026-08-01',
      },
    ];

    const conflicts = findIntraTimetableConflicts(slots, BatchGroup.GROUP_1, 4, [
      { afterPeriod: 2, durationMinutes: 10, label: 'Tea Break' },
    ]);

    expect(conflicts.length).toBe(1);
    expect(conflicts[0].message).toContain('crosses short break after Period 2');
  });

  it('allows parallel sections of the same partition but rejects different partitions in same period', () => {
    const parallelValidSlots: TimetableSlotResponse[] = [
      {
        id: 'slot-dv1',
        timetableId: 'tt-1',
        dayOfWeek: 1,
        periodNumber: 5,
        durationPeriods: 1,
        kind: SlotKind.LECTURE,
        sectionPartition: 'VA301',
        sectionCode: 'DV1',
        subGroupKey: 'VA301:DV1',
        subjectId: 'sub-1',
        subjectCode: '25VA301-DV',
        subjectName: 'DV',
        teacherId: 'tch-1',
        teacherName: 'DMP',
        createdAt: '2026-08-01',
        updatedAt: '2026-08-01',
      },
      {
        id: 'slot-dv2',
        timetableId: 'tt-1',
        dayOfWeek: 1,
        periodNumber: 5,
        durationPeriods: 1,
        kind: SlotKind.LECTURE,
        sectionPartition: 'VA301',
        sectionCode: 'DV2',
        subGroupKey: 'VA301:DV2',
        subjectId: 'sub-1',
        subjectCode: '25VA301-DV',
        subjectName: 'DV',
        teacherId: 'tch-2',
        teacherName: 'SOS',
        createdAt: '2026-08-01',
        updatedAt: '2026-08-01',
      },
      {
        id: 'slot-fcc',
        timetableId: 'tt-1',
        dayOfWeek: 1,
        periodNumber: 5,
        durationPeriods: 1,
        kind: SlotKind.LECTURE,
        sectionPartition: 'VA301',
        sectionCode: 'FCC',
        subGroupKey: 'VA301:FCC',
        subjectId: 'sub-2',
        subjectCode: '25VA301-FCC',
        subjectName: 'FCC',
        teacherId: 'tch-3',
        teacherName: 'SW',
        createdAt: '2026-08-01',
        updatedAt: '2026-08-01',
      },
    ];

    // Same partition VA301: DV1, DV2, FCC coexist without conflicts
    const conflicts = findIntraTimetableConflicts(parallelValidSlots, BatchGroup.GROUP_1);
    expect(conflicts.length).toBe(0);

    // Now introduce partition mismatch: a LAB section in the same Period 5
    const withPartitionMismatch: TimetableSlotResponse[] = [
      ...parallelValidSlots,
      {
        id: 'slot-g1',
        timetableId: 'tt-1',
        dayOfWeek: 1,
        periodNumber: 5,
        durationPeriods: 1,
        kind: SlotKind.LAB,
        sectionPartition: 'LAB',
        sectionCode: 'G1',
        subGroupKey: 'LAB:G1',
        subjectId: 'sub-3',
        subjectCode: '25CS305',
        subjectName: 'Lab',
        teacherId: 'tch-4',
        teacherName: 'VK',
        createdAt: '2026-08-01',
        updatedAt: '2026-08-01',
      },
    ];

    const mismatchConflicts = findIntraTimetableConflicts(withPartitionMismatch, BatchGroup.GROUP_1);
    expect(mismatchConflicts.length).toBeGreaterThan(0);
    expect(mismatchConflicts.some((c) => c.message.includes('Partition mismatch'))).toBe(true);
  });

  it('allows multi-period LECTURE to span short break, but flags LAB crossing short break', () => {
    const shortBreaks = [{ afterPeriod: 2, durationMinutes: 10 }];

    // Multi-period LECTURE P2-P3 spanning break after P2
    const lectureSlots: TimetableSlotResponse[] = [
      {
        id: 'lec-1',
        timetableId: 'tt-1',
        dayOfWeek: 1,
        periodNumber: 2,
        durationPeriods: 2,
        kind: SlotKind.LECTURE,
        subGroup: null,
        subGroupKey: 'ALL',
        subjectId: 'sub-1',
        subjectCode: 'CS101',
        subjectName: 'CS',
        teacherId: 'tch-1',
        teacherName: 'Smith',
        createdAt: '2026-08-01',
        updatedAt: '2026-08-01',
      },
    ];

    const lecConflicts = findIntraTimetableConflicts(
      lectureSlots,
      BatchGroup.GROUP_1,
      4,
      shortBreaks,
    );
    expect(lecConflicts.length).toBe(0);

    // Multi-period LAB P2-P3 spanning break after P2
    const labSlots: TimetableSlotResponse[] = [
      {
        id: 'lab-1',
        timetableId: 'tt-1',
        dayOfWeek: 1,
        periodNumber: 2,
        durationPeriods: 2,
        kind: SlotKind.LAB,
        subGroup: null,
        subGroupKey: 'ALL',
        subjectId: 'sub-2',
        subjectCode: 'CS102',
        subjectName: 'CS Lab',
        teacherId: 'tch-1',
        teacherName: 'Smith',
        createdAt: '2026-08-01',
        updatedAt: '2026-08-01',
      },
    ];

    const labConflicts = findIntraTimetableConflicts(
      labSlots,
      BatchGroup.GROUP_1,
      4,
      shortBreaks,
    );
    expect(labConflicts.length).toBe(1);
    expect(labConflicts[0].message).toContain('Lab crosses short break after Period 2');
  });
});
