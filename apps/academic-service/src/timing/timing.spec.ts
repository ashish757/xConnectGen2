import {
  calculatePeriodTimes,
  calculateAllPeriodTimes,
  DEFAULT_DAY_SETTINGS,
  doIntervalsOverlap,
  DaySettingsConfig,
  validateDaySettings,
} from '@xconnect/contracts';

describe('calculatePeriodTimes Pure Timing Function', () => {
  const settings: DaySettingsConfig = {
    firstLectureStart: '08:50',
    lectureMinutes: 50,
    lunchMinutes: 50,
    lecturesPerDay: 8,
    shortBreaks: [
      {
        afterPeriod: 2,
        durationMinutes: 10,
        label: 'Short Break',
      },
    ],
    breakAfterPeriod: 2,
    breakMinutes: 10,
  };

  describe('Lunch after Period 4', () => {
    it('calculates all 8 periods correctly with 10m break after P2 and 50m lunch after P4', () => {
      const periods = calculateAllPeriodTimes(settings, 4);
      expect(periods).toHaveLength(8);

      // P1: 08:50 to 09:40
      expect(periods[0]).toEqual({
        periodNumber: 1,
        startTime: '08:50',
        endTime: '09:40',
        startMinutes: 530,
        endMinutes: 580,
      });

      // P2: 09:40 to 10:30
      expect(periods[1]).toEqual({
        periodNumber: 2,
        startTime: '09:40',
        endTime: '10:30',
        startMinutes: 580,
        endMinutes: 630,
      });

      // 10m break (10:30 to 10:40)
      // P3: 10:40 to 11:30
      expect(periods[2]).toEqual({
        periodNumber: 3,
        startTime: '10:40',
        endTime: '11:30',
        startMinutes: 640,
        endMinutes: 690,
      });

      // P4: 11:30 to 12:20
      expect(periods[3]).toEqual({
        periodNumber: 4,
        startTime: '11:30',
        endTime: '12:20',
        startMinutes: 690,
        endMinutes: 740,
      });

      // 50m lunch (12:20 to 13:10)
      // P5: 13:10 to 14:00
      expect(periods[4]).toEqual({
        periodNumber: 5,
        startTime: '13:10',
        endTime: '14:00',
        startMinutes: 790,
        endMinutes: 840,
      });

      // P6: 14:00 to 14:50
      expect(periods[5]).toEqual({
        periodNumber: 6,
        startTime: '14:00',
        endTime: '14:50',
        startMinutes: 840,
        endMinutes: 890,
      });

      // P7: 14:50 to 15:40
      expect(periods[6]).toEqual({
        periodNumber: 7,
        startTime: '14:50',
        endTime: '15:40',
        startMinutes: 890,
        endMinutes: 940,
      });

      // P8: 15:40 to 16:30
      expect(periods[7]).toEqual({
        periodNumber: 8,
        startTime: '15:40',
        endTime: '16:30',
        startMinutes: 940,
        endMinutes: 990,
      });
    });
  });

  describe('Lunch after Period 5', () => {
    it('calculates all 8 periods correctly with 10m break after P2 and 50m lunch after P5', () => {
      const periods = calculateAllPeriodTimes(settings, 5);
      expect(periods).toHaveLength(8);

      // P1 to P4 match lunch after 4
      expect(periods[0].startTime).toBe('08:50');
      expect(periods[0].endTime).toBe('09:40');
      expect(periods[1].startTime).toBe('09:40');
      expect(periods[1].endTime).toBe('10:30');
      expect(periods[2].startTime).toBe('10:40');
      expect(periods[2].endTime).toBe('11:30');
      expect(periods[3].startTime).toBe('11:30');
      expect(periods[3].endTime).toBe('12:20');

      // P5: 12:20 to 13:10 (before lunch)
      expect(periods[4]).toEqual({
        periodNumber: 5,
        startTime: '12:20',
        endTime: '13:10',
        startMinutes: 740,
        endMinutes: 790,
      });

      // 50m lunch (13:10 to 14:00)
      // P6: 14:00 to 14:50
      expect(periods[5]).toEqual({
        periodNumber: 6,
        startTime: '14:00',
        endTime: '14:50',
        startMinutes: 840,
        endMinutes: 890,
      });

      // P7: 14:50 to 15:40
      expect(periods[6].startTime).toBe('14:50');
      expect(periods[6].endTime).toBe('15:40');

      // P8: 15:40 to 16:30
      expect(periods[7].startTime).toBe('15:40');
      expect(periods[7].endTime).toBe('16:30');
    });
  });

  describe('Teacher Clash Check: Section 2 Example', () => {
    it('verifies that P5 does NOT clash between lunch-after-4 and lunch-after-5', () => {
      const batchA_P5 = calculatePeriodTimes(5, settings, 4); // 13:10 - 14:00
      const batchB_P5 = calculatePeriodTimes(5, settings, 5); // 12:20 - 13:10

      const overlap = doIntervalsOverlap(
        batchA_P5.startMinutes,
        batchA_P5.endMinutes,
        batchB_P5.startMinutes,
        batchB_P5.endMinutes,
      );

      expect(overlap).toBe(false);
    });

    it('verifies that P6 DOES clash between lunch-after-4 and lunch-after-5', () => {
      const batchA_P6 = calculatePeriodTimes(6, settings, 4); // 14:00 - 14:50
      const batchB_P6 = calculatePeriodTimes(6, settings, 5); // 14:00 - 14:50

      const overlap = doIntervalsOverlap(
        batchA_P6.startMinutes,
        batchA_P6.endMinutes,
        batchB_P6.startMinutes,
        batchB_P6.endMinutes,
      );

      expect(overlap).toBe(true);
    });
  });

  describe('Validation & Error Handling', () => {
    it('throws when periodNumber is out of bounds', () => {
      expect(() => calculatePeriodTimes(0, settings, 4)).toThrow(
        /out of bounds/,
      );
      expect(() => calculatePeriodTimes(9, settings, 4)).toThrow(
        /out of bounds/,
      );
    });

    it('throws when firstLectureStart is malformed', () => {
      const badSettings = { ...settings, firstLectureStart: 'invalid' };
      expect(() => calculatePeriodTimes(1, badSettings, 4)).toThrow(
        /Invalid firstLectureStart/,
      );
    });

    it('throws when computed day ends after midnight', () => {
      const lateSettings: DaySettingsConfig = {
        firstLectureStart: '20:00',
        lectureMinutes: 60,
        lunchMinutes: 60,
        lecturesPerDay: 8,
        shortBreaks: [],
      };
      expect(() => calculatePeriodTimes(8, lateSettings, 4)).toThrow(
        /Computed day ends after midnight/,
      );
    });
  });

  describe('Multiple Short Breaks Support', () => {
    it('supports multiple short breaks (e.g. 10m after P2 and 15m after P6)', () => {
      const multiBreakSettings: DaySettingsConfig = {
        firstLectureStart: '08:50',
        lectureMinutes: 50,
        lunchMinutes: 50,
        lecturesPerDay: 8,
        shortBreaks: [
          { afterPeriod: 2, durationMinutes: 10, label: 'Morning Tea' },
          { afterPeriod: 6, durationMinutes: 15, label: 'Afternoon Tea' },
        ],
      };

      const periods = calculateAllPeriodTimes(multiBreakSettings, 4);
      // P1: 08:50 - 09:40
      expect(periods[0].startTime).toBe('08:50');
      // P2: 09:40 - 10:30
      expect(periods[1].startTime).toBe('09:40');
      // Break: 10:30 - 10:40
      // P3: 10:40 - 11:30
      expect(periods[2].startTime).toBe('10:40');
      // P4: 11:30 - 12:20
      expect(periods[3].startTime).toBe('11:30');
      // Lunch: 12:20 - 13:10
      // P5: 13:10 - 14:00
      expect(periods[4].startTime).toBe('13:10');
      // P6: 14:00 - 14:50
      expect(periods[5].startTime).toBe('14:00');
      // Break 2 (15m): 14:50 - 15:05
      // P7: 15:05 - 15:55
      expect(periods[6].startTime).toBe('15:05');
      expect(periods[6].endTime).toBe('15:55');
      // P8: 15:55 - 16:45
      expect(periods[7].startTime).toBe('15:55');
      expect(periods[7].endTime).toBe('16:45');
    });
  });

  describe('validateDaySettings', () => {
    it('passes for valid settings', () => {
      expect(() => validateDaySettings(settings, 4)).not.toThrow();
    });

    it('rejects break position matching lunchAfterPeriod', () => {
      expect(() => validateDaySettings(settings, 2)).toThrow(
        /cannot equal short break position/,
      );
    });

    it('rejects duplicate break positions', () => {
      const duplicateBreakSettings: DaySettingsConfig = {
        ...settings,
        shortBreaks: [
          { afterPeriod: 2, durationMinutes: 10 },
          { afterPeriod: 2, durationMinutes: 15 },
        ],
      };
      expect(() => validateDaySettings(duplicateBreakSettings, 4)).toThrow(
        /Duplicate short break/,
      );
    });

    it('rejects break afterPeriod out of range', () => {
      const outOfRangeSettings: DaySettingsConfig = {
        ...settings,
        shortBreaks: [{ afterPeriod: 8, durationMinutes: 10 }],
      };
      expect(() => validateDaySettings(outOfRangeSettings, 4)).toThrow(
        /is invalid; must be between 1 and 7/,
      );
    });
  });
});
