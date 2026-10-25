import {
  BatchGroup,
  DEFAULT_DAY_SETTINGS,
  ErrorCode,
  SlotKind,
  SubGroup,
} from '@xconnect/contracts';
import { RpcException } from '@nestjs/microservices';
import { ClockService } from '../clock/clock.service';
import {
  CandidateSlot,
  ResolvedSlot,
  TimetableConflictService,
} from './timetable-conflict.service';

describe('TimetableConflictService', () => {
  let service: TimetableConflictService;
  let clockService: ClockService;

  beforeEach(() => {
    clockService = new ClockService();
    service = new TimetableConflictService(clockService);
  });

  describe('doDatesOverlap', () => {
    it('returns true when date ranges overlap', () => {
      expect(
        service.doDatesOverlap('2026-08-01', '2026-12-31', '2026-10-01', null),
      ).toBe(true);
      expect(
        service.doDatesOverlap('2026-08-01', '2026-10-01', '2026-10-01', '2026-12-31'),
      ).toBe(true);
    });

    it('returns false when date ranges do not overlap', () => {
      expect(
        service.doDatesOverlap('2026-08-01', '2026-09-30', '2026-10-01', '2026-12-31'),
      ).toBe(false);
      expect(
        service.doDatesOverlap('2026-11-01', '2026-12-31', '2026-08-01', '2026-10-31'),
      ).toBe(false);
    });
  });

  describe('validateSlotKindAndSubGroup', () => {
    it('allows LECTURE with null subGroup', () => {
      const res = service.validateSlotKindAndSubGroup(SlotKind.LECTURE, null);
      expect(res).toEqual({ subGroup: null, subGroupKey: 'ALL' });
    });

    it('rejects LECTURE with a subGroup', () => {
      expect(() =>
        service.validateSlotKindAndSubGroup(SlotKind.LECTURE, SubGroup.G1),
      ).toThrow(RpcException);
    });

    it('allows LAB with null (ALL), G1, or G2', () => {
      expect(
        service.validateSlotKindAndSubGroup(SlotKind.LAB, null),
      ).toEqual({ subGroup: null, subGroupKey: 'ALL' });

      expect(
        service.validateSlotKindAndSubGroup(SlotKind.LAB, SubGroup.G1),
      ).toEqual({ subGroup: SubGroup.G1, subGroupKey: 'G1' });

      expect(
        service.validateSlotKindAndSubGroup(SlotKind.LAB, SubGroup.G2),
      ).toEqual({ subGroup: SubGroup.G2, subGroupKey: 'G2' });
    });
  });

  describe('resolveSlotTimes and lunch boundaries', () => {
    it('resolves times for a single period', () => {
      const timeInfo = service.resolveSlotTimes(
        1,
        1,
        DEFAULT_DAY_SETTINGS,
        4,
      );
      expect(timeInfo.startTime).toBe('08:50');
      expect(timeInfo.endTime).toBe('09:40');
      expect(timeInfo.startMinutes).toBe(530);
      expect(timeInfo.endMinutes).toBe(580);
    });

    it('resolves times for 2-period lab in GROUP_1 (P1-P2)', () => {
      const timeInfo = service.resolveSlotTimes(
        1,
        2,
        DEFAULT_DAY_SETTINGS,
        4,
      );
      expect(timeInfo.startTime).toBe('08:50');
      expect(timeInfo.endTime).toBe('10:30');
      expect(timeInfo.startMinutes).toBe(530);
      expect(timeInfo.endMinutes).toBe(630);
    });

    it('rejects multi-period slot spanning across lunch break in GROUP_1 (P4-P5)', () => {
      expect(() =>
        service.resolveSlotTimes(4, 2, DEFAULT_DAY_SETTINGS, 4),
      ).toThrow(RpcException);
    });

    it('allows 2-period slot in GROUP_2 spanning P4-P5 since lunch is after P5 in G2', () => {
      const timeInfo = service.resolveSlotTimes(
        4,
        2,
        DEFAULT_DAY_SETTINGS,
        5,
      );
      expect(timeInfo.startTime).toBe('11:30');
      expect(timeInfo.endTime).toBe('13:10');
    });

    it('rejects multi-period slot spanning across lunch break in GROUP_2 (P5-P6)', () => {
      expect(() =>
        service.resolveSlotTimes(5, 2, DEFAULT_DAY_SETTINGS, 5),
      ).toThrow(RpcException);
    });

    it('rejects period outside bell schedule', () => {
      expect(() =>
        service.resolveSlotTimes(9, 1, DEFAULT_DAY_SETTINGS, 4),
      ).toThrow(RpcException);
    });

    it('allows multi-period LECTURE to span short break, but rejects LAB', () => {
      const settingsWithBreak = {
        ...DEFAULT_DAY_SETTINGS,
        shortBreaks: [{ afterPeriod: 2, durationMinutes: 10 }],
      };

      // Spanning P2-P3 (break after P2) as LECTURE is allowed
      const lecInfo = service.resolveSlotTimes(
        2,
        2,
        settingsWithBreak,
        4,
        SlotKind.LECTURE,
      );
      expect(lecInfo.startTime).toBe('09:40');

      // Spanning P2-P3 as LAB is forbidden
      expect(() =>
        service.resolveSlotTimes(2, 2, settingsWithBreak, 4, SlotKind.LAB),
      ).toThrow(RpcException);
    });
  });

  describe('checkIntraTimetableBatchCollisions', () => {
    it('detects collision when two whole-batch (ALL) slots overlap in periods', () => {
      const slots: CandidateSlot[] = [
        {
          dayOfWeek: 1,
          periodNumber: 1,
          durationPeriods: 1,
          subjectId: 'sub-1',
          subjectCode: 'CS101',
          subjectName: 'Intro CS',
          teacherId: 't-1',
          teacherName: 'Teacher 1',
          kind: SlotKind.LECTURE,
          subGroup: null,
          subGroupKey: 'ALL',
        },
        {
          dayOfWeek: 1,
          periodNumber: 1,
          durationPeriods: 1,
          subjectId: 'sub-2',
          subjectCode: 'MA101',
          subjectName: 'Calculus',
          teacherId: 't-2',
          teacherName: 'Teacher 2',
          kind: SlotKind.LECTURE,
          subGroup: null,
          subGroupKey: 'ALL',
        },
      ];

      const conflicts = service.checkIntraTimetableBatchCollisions(slots);
      expect(conflicts.length).toBe(1);
      expect(conflicts[0].type).toBe('BATCH_CONFLICT');
    });

    it('detects collision when whole-batch slot conflicts with G1 slot in same period', () => {
      const slots: CandidateSlot[] = [
        {
          dayOfWeek: 1,
          periodNumber: 2,
          durationPeriods: 1,
          subjectId: 'sub-1',
          subjectCode: 'CS101',
          subjectName: 'Intro CS',
          teacherId: 't-1',
          teacherName: 'Teacher 1',
          kind: SlotKind.LECTURE,
          subGroup: null,
          subGroupKey: 'ALL',
        },
        {
          dayOfWeek: 1,
          periodNumber: 2,
          durationPeriods: 1,
          subjectId: 'sub-2',
          subjectCode: 'CS102',
          subjectName: 'Lab CS',
          teacherId: 't-2',
          teacherName: 'Teacher 2',
          kind: SlotKind.LAB,
          subGroup: SubGroup.G1,
          subGroupKey: 'G1',
        },
      ];

      const conflicts = service.checkIntraTimetableBatchCollisions(slots);
      expect(conflicts.length).toBe(1);
      expect(conflicts[0].type).toBe('BATCH_CONFLICT');
    });

    it('allows concurrent G1 and G2 lab slots in the same period', () => {
      const slots: CandidateSlot[] = [
        {
          dayOfWeek: 1,
          periodNumber: 2,
          durationPeriods: 2,
          subjectId: 'sub-1',
          subjectCode: 'CS102',
          subjectName: 'Lab CS G1',
          teacherId: 't-1',
          teacherName: 'Teacher 1',
          kind: SlotKind.LAB,
          subGroup: SubGroup.G1,
          subGroupKey: 'G1',
        },
        {
          dayOfWeek: 1,
          periodNumber: 2,
          durationPeriods: 2,
          subjectId: 'sub-2',
          subjectCode: 'PH102',
          subjectName: 'Lab Physics G2',
          teacherId: 't-2',
          teacherName: 'Teacher 2',
          kind: SlotKind.LAB,
          subGroup: SubGroup.G2,
          subGroupKey: 'G2',
        },
      ];

      const conflicts = service.checkIntraTimetableBatchCollisions(slots);
      expect(conflicts.length).toBe(0);
    });

    it('allows concurrent slots for different sections of the SAME partition (Rule d: DV1, DV2, FCC in VA301)', () => {
      const slots: CandidateSlot[] = [
        {
          dayOfWeek: 2,
          periodNumber: 3,
          durationPeriods: 1,
          subjectId: 's-1',
          subjectCode: 'DV1',
          subjectName: 'Dev Track 1',
          teacherId: 't-1',
          teacherName: 'Teacher 1',
          kind: SlotKind.LECTURE,
          subGroupKey: 'VA301:DV1',
          sectionPartition: 'VA301',
          sectionCode: 'DV1',
        },
        {
          dayOfWeek: 2,
          periodNumber: 3,
          durationPeriods: 1,
          subjectId: 's-2',
          subjectCode: 'DV2',
          subjectName: 'Dev Track 2',
          teacherId: 't-2',
          teacherName: 'Teacher 2',
          kind: SlotKind.LECTURE,
          subGroupKey: 'VA301:DV2',
          sectionPartition: 'VA301',
          sectionCode: 'DV2',
        },
        {
          dayOfWeek: 2,
          periodNumber: 3,
          durationPeriods: 1,
          subjectId: 's-3',
          subjectCode: 'FCC',
          subjectName: 'FCC Track',
          teacherId: 't-3',
          teacherName: 'Teacher 3',
          kind: SlotKind.LECTURE,
          subGroupKey: 'VA301:FCC',
          sectionPartition: 'VA301',
          sectionCode: 'FCC',
        },
      ];

      const conflicts = service.checkIntraTimetableBatchCollisions(slots);
      expect(conflicts.length).toBe(0);
    });

    it('rejects concurrent slots with DIFFERENT partitions in the same period (Rule b: VA301 vs LAB)', () => {
      const slots: CandidateSlot[] = [
        {
          dayOfWeek: 2,
          periodNumber: 3,
          durationPeriods: 1,
          subjectId: 's-1',
          subjectCode: 'DV1',
          subjectName: 'Dev Track 1',
          teacherId: 't-1',
          teacherName: 'Teacher 1',
          kind: SlotKind.LECTURE,
          subGroupKey: 'VA301:DV1',
          sectionPartition: 'VA301',
          sectionCode: 'DV1',
        },
        {
          dayOfWeek: 2,
          periodNumber: 3,
          durationPeriods: 1,
          subjectId: 's-2',
          subjectCode: 'LAB-G1',
          subjectName: 'Lab G1',
          teacherId: 't-2',
          teacherName: 'Teacher 2',
          kind: SlotKind.LAB,
          subGroupKey: 'LAB:G1',
          sectionPartition: 'LAB',
          sectionCode: 'G1',
        },
      ];

      const conflicts = service.checkIntraTimetableBatchCollisions(slots);
      expect(conflicts.length).toBe(1);
      expect(conflicts[0].message).toContain('Partition mismatch');
    });

    it('rejects concurrent slots with the SAME section (Rule c: duplicate DV1)', () => {
      const slots: CandidateSlot[] = [
        {
          dayOfWeek: 2,
          periodNumber: 3,
          durationPeriods: 1,
          subjectId: 's-1',
          subjectCode: 'DV1-A',
          subjectName: 'Dev Track 1A',
          teacherId: 't-1',
          teacherName: 'Teacher 1',
          kind: SlotKind.LECTURE,
          subGroupKey: 'VA301:DV1',
          sectionPartition: 'VA301',
          sectionCode: 'DV1',
        },
        {
          dayOfWeek: 2,
          periodNumber: 3,
          durationPeriods: 1,
          subjectId: 's-2',
          subjectCode: 'DV1-B',
          subjectName: 'Dev Track 1B',
          teacherId: 't-2',
          teacherName: 'Teacher 2',
          kind: SlotKind.LECTURE,
          subGroupKey: 'VA301:DV1',
          sectionPartition: 'VA301',
          sectionCode: 'DV1',
        },
      ];

      const conflicts = service.checkIntraTimetableBatchCollisions(slots);
      expect(conflicts.length).toBe(1);
      expect(conflicts[0].message).toContain('Duplicate section assignment');
    });

    it('rejects concurrent slots when multi-group slot overlaps with another slot (e.g. G1,G2 vs G1)', () => {
      const slots: CandidateSlot[] = [
        {
          dayOfWeek: 1,
          periodNumber: 2,
          durationPeriods: 1,
          subjectId: 's-1',
          subjectCode: 'CS101',
          subjectName: 'Algorithms',
          teacherId: 't-1',
          teacherName: 'Teacher 1',
          kind: SlotKind.LECTURE,
          subGroupKey: 'LAB:G1,G2',
          sectionPartition: 'LAB',
          sectionCode: 'G1,G2',
        },
        {
          dayOfWeek: 1,
          periodNumber: 2,
          durationPeriods: 1,
          subjectId: 's-2',
          subjectCode: 'CS102',
          subjectName: 'Data Structures',
          teacherId: 't-2',
          teacherName: 'Teacher 2',
          kind: SlotKind.LECTURE,
          subGroupKey: 'LAB:G1',
          sectionPartition: 'LAB',
          sectionCode: 'G1',
        },
      ];

      const conflicts = service.checkIntraTimetableBatchCollisions(slots);
      expect(conflicts.length).toBe(1);
      expect(conflicts[0].message).toContain('Duplicate section assignment');
      expect(conflicts[0].message).toContain('G1');
    });

    it('allows concurrent slots when multi-group slot is disjoint from another group slot (e.g. G1,G2 vs G3)', () => {
      const slots: CandidateSlot[] = [
        {
          dayOfWeek: 1,
          periodNumber: 2,
          durationPeriods: 1,
          subjectId: 's-1',
          subjectCode: 'CS101',
          subjectName: 'Algorithms',
          teacherId: 't-1',
          teacherName: 'Teacher 1',
          kind: SlotKind.LECTURE,
          subGroupKey: 'LAB:G1,G2',
          sectionPartition: 'LAB',
          sectionCode: 'G1,G2',
        },
        {
          dayOfWeek: 1,
          periodNumber: 2,
          durationPeriods: 1,
          subjectId: 's-2',
          subjectCode: 'CS102',
          subjectName: 'Data Structures',
          teacherId: 't-2',
          teacherName: 'Teacher 2',
          kind: SlotKind.LECTURE,
          subGroupKey: 'LAB:G3',
          sectionPartition: 'LAB',
          sectionCode: 'G3',
        },
      ];

      const conflicts = service.checkIntraTimetableBatchCollisions(slots);
      expect(conflicts.length).toBe(0);
    });
  });

  describe('Group 1 vs Group 2 Clock-Time Teacher Conflict (Core Requirement)', () => {
    it('does NOT conflict when a teacher has P5 in Group 1 and P5 in Group 2 (different clock times due to lunch)', () => {
      // In Group 1: P5 is 13:10 to 14:00 (790 to 840 min)
      const slotG1: ResolvedSlot = {
        id: 'slot-1',
        timetableId: 'tt-1',
        batchCode: 'CSE-G1',
        batchGroup: BatchGroup.GROUP_1,
        dayOfWeek: 1,
        periodNumber: 5,
        durationPeriods: 1,
        subjectId: 'sub-1',
        subjectCode: 'CS101',
        subjectName: 'Algorithms',
        teacherId: 'teacher-shared',
        teacherName: 'Prof. Sharma',
        kind: SlotKind.LECTURE,
        subGroup: null,
        subGroupKey: 'ALL',
        timeInfo: {
          startTime: '13:10',
          endTime: '14:00',
          startMinutes: 790,
          endMinutes: 840,
        },
      };

      // In Group 2: P5 is 12:20 to 13:10 (740 to 790 min)
      const slotG2: ResolvedSlot = {
        id: 'slot-2',
        timetableId: 'tt-2',
        batchCode: 'ME-G2',
        batchGroup: BatchGroup.GROUP_2,
        dayOfWeek: 1,
        periodNumber: 5,
        durationPeriods: 1,
        subjectId: 'sub-2',
        subjectCode: 'ME101',
        subjectName: 'Thermodynamics',
        teacherId: 'teacher-shared',
        teacherName: 'Prof. Sharma',
        kind: SlotKind.LECTURE,
        subGroup: null,
        subGroupKey: 'ALL',
        timeInfo: {
          startTime: '12:20',
          endTime: '13:10',
          startMinutes: 740,
          endMinutes: 790,
        },
      };

      const conflicts = service.checkTeacherClockConflicts([slotG1], [slotG2]);
      expect(conflicts.length).toBe(0);
    });

    it('CONFLICTS when a teacher has P4 in Group 1 and P4 in Group 2 (both are 11:30 to 12:20)', () => {
      const slotG1: ResolvedSlot = {
        id: 'slot-1',
        timetableId: 'tt-1',
        batchCode: 'CSE-G1',
        batchGroup: BatchGroup.GROUP_1,
        dayOfWeek: 1,
        periodNumber: 4,
        durationPeriods: 1,
        subjectId: 'sub-1',
        subjectCode: 'CS101',
        subjectName: 'Algorithms',
        teacherId: 'teacher-shared',
        teacherName: 'Prof. Sharma',
        kind: SlotKind.LECTURE,
        subGroup: null,
        subGroupKey: 'ALL',
        timeInfo: {
          startTime: '11:30',
          endTime: '12:20',
          startMinutes: 690,
          endMinutes: 740,
        },
      };

      const slotG2: ResolvedSlot = {
        id: 'slot-2',
        timetableId: 'tt-2',
        batchCode: 'ME-G2',
        batchGroup: BatchGroup.GROUP_2,
        dayOfWeek: 1,
        periodNumber: 4,
        durationPeriods: 1,
        subjectId: 'sub-2',
        subjectCode: 'ME101',
        subjectName: 'Thermodynamics',
        teacherId: 'teacher-shared',
        teacherName: 'Prof. Sharma',
        kind: SlotKind.LECTURE,
        subGroup: null,
        subGroupKey: 'ALL',
        timeInfo: {
          startTime: '11:30',
          endTime: '12:20',
          startMinutes: 690,
          endMinutes: 740,
        },
      };

      const conflicts = service.checkTeacherClockConflicts([slotG1], [slotG2]);
      expect(conflicts.length).toBe(1);
      expect(conflicts[0].type).toBe('TEACHER_CONFLICT');
      expect(conflicts[0].teacherId).toBe('teacher-shared');
    });

    it('CONFLICTS when a teacher is assigned to both G1 and G2 lab in same batch at same period', () => {
      const slotG1: ResolvedSlot = {
        id: 'slot-1',
        timetableId: 'tt-1',
        batchCode: 'CSE-1',
        batchGroup: BatchGroup.GROUP_1,
        dayOfWeek: 2,
        periodNumber: 1,
        durationPeriods: 2,
        subjectId: 'sub-1',
        subjectCode: 'CS102',
        subjectName: 'Data Structures Lab',
        teacherId: 'teacher-same',
        teacherName: 'Prof. Verma',
        kind: SlotKind.LAB,
        subGroup: SubGroup.G1,
        subGroupKey: 'G1',
        timeInfo: {
          startTime: '08:50',
          endTime: '10:30',
          startMinutes: 530,
          endMinutes: 630,
        },
      };

      const slotG2: ResolvedSlot = {
        id: 'slot-2',
        timetableId: 'tt-1',
        batchCode: 'CSE-1',
        batchGroup: BatchGroup.GROUP_1,
        dayOfWeek: 2,
        periodNumber: 1,
        durationPeriods: 2,
        subjectId: 'sub-2',
        subjectCode: 'CS103',
        subjectName: 'Hardware Lab',
        teacherId: 'teacher-same',
        teacherName: 'Prof. Verma',
        kind: SlotKind.LAB,
        subGroup: SubGroup.G2,
        subGroupKey: 'G2',
        timeInfo: {
          startTime: '08:50',
          endTime: '10:30',
          startMinutes: 530,
          endMinutes: 630,
        },
      };

      const conflicts = service.checkTeacherClockConflicts([slotG1], [slotG2]);
      expect(conflicts.length).toBe(1);
      expect(conflicts[0].type).toBe('TEACHER_CONFLICT');
    });
  });
});
