import {
  calculatePeriodTimes,
  calculateAllPeriodTimes,
  DEFAULT_DAY_SETTINGS,
  doIntervalsOverlap,
  DaySettingsConfig,
} from '@xconnect/contracts';

describe('calculatePeriodTimes Pure Timing Function', () => {
  const settings: DaySettingsConfig = {
    firstLectureStart: '08:50',
    lectureMinutes: 50,
    breakAfterPeriod: 2,
    breakMinutes: 10,
    lunchMinutes: 50,
    lecturesPerDay: 8,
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
      };
      expect(() => calculatePeriodTimes(8, lateSettings, 4)).toThrow(
        /Computed day ends after midnight/,
      );
    });
  });
});
