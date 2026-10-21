import {
  calculateAttendancePercentage,
  AttendanceCounts,
  AttendancePolicyConfig,
} from './attendance-calculation';

describe('calculateAttendancePercentage', () => {
  const defaultPolicy: AttendancePolicyConfig = {
    exemptExcludedFromTotal: true,
    leaveCountsAsPresent: false,
    minimumPercentage: 75.0,
  };

  describe('Zero lectures / Empty state', () => {
    it('returns 100% and belowMinimum: false when all counts are 0', () => {
      const counts: AttendanceCounts = { present: 0, absent: 0, exempt: 0, leave: 0 };
      const res = calculateAttendancePercentage(counts, defaultPolicy);

      expect(res.totalCounted).toBe(0);
      expect(res.effectivePresent).toBe(0);
      expect(res.percentage).toBe(100.0);
      expect(res.belowMinimum).toBe(false);
    });

    it('returns 100% and belowMinimum: false when only EXEMPT records exist and exempt is excluded', () => {
      const counts: AttendanceCounts = { present: 0, absent: 0, exempt: 5, leave: 0 };
      const res = calculateAttendancePercentage(counts, defaultPolicy);

      expect(res.totalCounted).toBe(0);
      expect(res.effectivePresent).toBe(0);
      expect(res.percentage).toBe(100.0);
      expect(res.belowMinimum).toBe(false);
    });
  });

  describe('Default Policy (exemptExcludedFromTotal: true, leaveCountsAsPresent: false, min: 75%)', () => {
    it('calculates 100% attendance when all counted lectures are present', () => {
      const counts: AttendanceCounts = { present: 10, absent: 0, exempt: 2, leave: 0 };
      const res = calculateAttendancePercentage(counts, defaultPolicy);

      expect(res.totalCounted).toBe(10);
      expect(res.effectivePresent).toBe(10);
      expect(res.percentage).toBe(100.0);
      expect(res.belowMinimum).toBe(false);
    });

    it('calculates exactly 75.0% and flags belowMinimum as false', () => {
      const counts: AttendanceCounts = { present: 3, absent: 1, exempt: 1, leave: 0 };
      const res = calculateAttendancePercentage(counts, defaultPolicy);

      expect(res.totalCounted).toBe(4);
      expect(res.effectivePresent).toBe(3);
      expect(res.percentage).toBe(75.0);
      expect(res.belowMinimum).toBe(false);
    });

    it('calculates 0% attendance and flags belowMinimum as true when all are absent', () => {
      const counts: AttendanceCounts = { present: 0, absent: 4, exempt: 0, leave: 0 };
      const res = calculateAttendancePercentage(counts, defaultPolicy);

      expect(res.totalCounted).toBe(4);
      expect(res.effectivePresent).toBe(0);
      expect(res.percentage).toBe(0.0);
      expect(res.belowMinimum).toBe(true);
    });

    it('treats LEAVE as absent by default (in denominator, not in numerator)', () => {
      const counts: AttendanceCounts = { present: 3, absent: 0, exempt: 0, leave: 1 };
      const res = calculateAttendancePercentage(counts, defaultPolicy);

      expect(res.totalCounted).toBe(4);
      expect(res.effectivePresent).toBe(3);
      expect(res.percentage).toBe(75.0);
      expect(res.belowMinimum).toBe(false);
    });

    it('flags belowMinimum as true when percentage < 75%', () => {
      const counts: AttendanceCounts = { present: 2, absent: 1, exempt: 0, leave: 0 };
      const res = calculateAttendancePercentage(counts, defaultPolicy);

      expect(res.totalCounted).toBe(3);
      expect(res.effectivePresent).toBe(2);
      expect(res.percentage).toBe(66.67);
      expect(res.belowMinimum).toBe(true);
    });
  });

  describe('Policy combination: exemptExcludedFromTotal: false (EXEMPT counts in denominator)', () => {
    const policy: AttendancePolicyConfig = {
      exemptExcludedFromTotal: false,
      leaveCountsAsPresent: false,
      minimumPercentage: 75.0,
    };

    it('includes EXEMPT in denominator reducing attendance percentage', () => {
      // 3 present, 0 absent, 1 exempt -> total 4 -> 3/4 = 75%
      const counts: AttendanceCounts = { present: 3, absent: 0, exempt: 1, leave: 0 };
      const res = calculateAttendancePercentage(counts, policy);

      expect(res.totalCounted).toBe(4);
      expect(res.effectivePresent).toBe(3);
      expect(res.percentage).toBe(75.0);
      expect(res.belowMinimum).toBe(false);
    });

    it('flags belowMinimum when EXEMPT causes drop below threshold', () => {
      // 3 present, 1 absent, 1 exempt -> total 5 -> 3/5 = 60%
      const counts: AttendanceCounts = { present: 3, absent: 1, exempt: 1, leave: 0 };
      const res = calculateAttendancePercentage(counts, policy);

      expect(res.totalCounted).toBe(5);
      expect(res.effectivePresent).toBe(3);
      expect(res.percentage).toBe(60.0);
      expect(res.belowMinimum).toBe(true);
    });
  });

  describe('Policy combination: leaveCountsAsPresent: true (LEAVE counts in numerator)', () => {
    const policy: AttendancePolicyConfig = {
      exemptExcludedFromTotal: true,
      leaveCountsAsPresent: true,
      minimumPercentage: 75.0,
    };

    it('counts LEAVE as present in numerator', () => {
      // 2 present, 2 leave, 0 absent, 0 exempt -> total 4, effective 4 -> 100%
      const counts: AttendanceCounts = { present: 2, absent: 0, exempt: 0, leave: 2 };
      const res = calculateAttendancePercentage(counts, policy);

      expect(res.totalCounted).toBe(4);
      expect(res.effectivePresent).toBe(4);
      expect(res.percentage).toBe(100.0);
      expect(res.belowMinimum).toBe(false);
    });

    it('combines present and leave against absent', () => {
      // 2 present, 1 leave, 1 absent -> total 4, effective 3 -> 75%
      const counts: AttendanceCounts = { present: 2, absent: 1, exempt: 0, leave: 1 };
      const res = calculateAttendancePercentage(counts, policy);

      expect(res.totalCounted).toBe(4);
      expect(res.effectivePresent).toBe(3);
      expect(res.percentage).toBe(75.0);
      expect(res.belowMinimum).toBe(false);
    });
  });

  describe('Policy combination: both exemptExcludedFromTotal: false AND leaveCountsAsPresent: true', () => {
    const policy: AttendancePolicyConfig = {
      exemptExcludedFromTotal: false,
      leaveCountsAsPresent: true,
      minimumPercentage: 80.0,
    };

    it('handles all 4 statuses simultaneously with custom 80% threshold', () => {
      // 6 present, 2 leave, 1 absent, 1 exempt
      // effectivePresent = 6 + 2 = 8
      // totalCounted = 6 + 1 + 2 + 1 = 10
      // percentage = 80.0%
      const counts: AttendanceCounts = { present: 6, absent: 1, exempt: 1, leave: 2 };
      const res = calculateAttendancePercentage(counts, policy);

      expect(res.totalCounted).toBe(10);
      expect(res.effectivePresent).toBe(8);
      expect(res.percentage).toBe(80.0);
      expect(res.belowMinimum).toBe(false);
    });

    it('flags below 80% threshold', () => {
      // 6 present, 1 leave, 2 absent, 1 exempt
      // effectivePresent = 6 + 1 = 7
      // totalCounted = 10 -> 70.0%
      const counts: AttendanceCounts = { present: 6, absent: 2, exempt: 1, leave: 1 };
      const res = calculateAttendancePercentage(counts, policy);

      expect(res.totalCounted).toBe(10);
      expect(res.effectivePresent).toBe(7);
      expect(res.percentage).toBe(70.0);
      expect(res.belowMinimum).toBe(true);
    });
  });

  describe('Rounding precision and boundary values', () => {
    it('rounds to two decimal places (e.g. 1/7 = 14.29%)', () => {
      const counts: AttendanceCounts = { present: 1, absent: 6, exempt: 0, leave: 0 };
      const res = calculateAttendancePercentage(counts, defaultPolicy);

      expect(res.totalCounted).toBe(7);
      expect(res.percentage).toBe(14.29);
      expect(res.belowMinimum).toBe(true);
    });

    it('rounds 2/3 to 66.67%', () => {
      const counts: AttendanceCounts = { present: 2, absent: 1, exempt: 0, leave: 0 };
      const res = calculateAttendancePercentage(counts, defaultPolicy);

      expect(res.percentage).toBe(66.67);
    });

    it('handles negative counts defensively by treating them as 0', () => {
      const counts: AttendanceCounts = { present: -2, absent: 4, exempt: -1, leave: 0 };
      const res = calculateAttendancePercentage(counts, defaultPolicy);

      expect(res.totalCounted).toBe(4);
      expect(res.effectivePresent).toBe(0);
      expect(res.percentage).toBe(0.0);
    });
  });
});
