import { ClockService, IST_TIMEZONE } from './clock.service';
import { DateTime } from 'luxon';

describe('ClockService', () => {
  let clockService: ClockService;

  beforeEach(() => {
    clockService = new ClockService();
  });

  describe('Timezone & Formatting', () => {
    it('uses Asia/Kolkata timezone', () => {
      expect(clockService.timezone).toBe(IST_TIMEZONE);
    });

    it('returns a valid IST calendar day in YYYY-MM-DD format', () => {
      const today = clockService.todayIst();
      expect(today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it('converts instant to IST DateTime', () => {
      const utcDate = new Date('2026-10-21T00:00:00.000Z');
      const dt = clockService.toIst(utcDate);
      expect(dt.zoneName).toBe(IST_TIMEZONE);
      // UTC 00:00:00 is 05:30:00 in IST (+05:30)
      expect(dt.hour).toBe(5);
      expect(dt.minute).toBe(30);
    });
  });

  describe('Midnight Boundaries', () => {
    it('converts calendar day to accurate UTC range crossing midnight boundary', () => {
      const calendarDay = '2026-10-21';
      const { startUtc, endUtc } = clockService.calendarDayToUtcRange(calendarDay);

      // IST is UTC+05:30
      // 2026-10-21 00:00:00.000 IST -> 2026-10-20 18:30:00.000 UTC
      expect(startUtc.toISOString()).toBe('2026-10-20T18:30:00.000Z');

      // 2026-10-21 23:59:59.999 IST -> 2026-10-21 18:29:59.999 UTC
      expect(endUtc.toISOString()).toBe('2026-10-21T18:29:59.999Z');

      // Boundary test: verify exact 24 hours duration minus 1 ms
      const diffMs = endUtc.getTime() - startUtc.getTime();
      expect(diffMs).toBe(24 * 60 * 60 * 1000 - 1);
    });

    it('correctly maps 23:59 UTC to next calendar day in IST', () => {
      // 2026-10-20 23:59:00 UTC is 2026-10-21 05:29:00 IST
      const utcDate = new Date('2026-10-20T23:59:00.000Z');
      const istDt = clockService.toIst(utcDate);
      expect(istDt.toFormat('yyyy-MM-dd')).toBe('2026-10-21');
    });

    it('correctly maps 18:29 UTC to same calendar day in IST and 18:30 UTC to next day in IST', () => {
      const justBeforeMidnightIst = new Date('2026-10-20T18:29:59.000Z');
      const justAfterMidnightIst = new Date('2026-10-20T18:30:01.000Z');

      expect(clockService.toIst(justBeforeMidnightIst).toFormat('yyyy-MM-dd')).toBe('2026-10-20');
      expect(clockService.toIst(justAfterMidnightIst).toFormat('yyyy-MM-dd')).toBe('2026-10-21');
    });
  });

  describe('timeToMinutes & Comparisons', () => {
    it('converts HH:MM to minutes from midnight', () => {
      expect(clockService.timeToMinutes('00:00')).toBe(0);
      expect(clockService.timeToMinutes('08:50')).toBe(8 * 60 + 50);
      expect(clockService.timeToMinutes('12:20')).toBe(12 * 60 + 20);
      expect(clockService.timeToMinutes('23:59')).toBe(23 * 60 + 59);
    });

    it('throws on invalid time format', () => {
      expect(() => clockService.timeToMinutes('24:00')).toThrow();
      expect(() => clockService.timeToMinutes('12:60')).toThrow();
      expect(() => clockService.timeToMinutes('invalid')).toThrow();
    });

    it('compares times accurately', () => {
      expect(clockService.isBeforeTime('08:50', '09:40')).toBe(true);
      expect(clockService.isBeforeTime('09:40', '08:50')).toBe(false);
      expect(clockService.isBeforeTime('08:50', '08:50')).toBe(false);

      expect(clockService.isBeforeOrEqualTime('08:50', '08:50')).toBe(true);
      expect(clockService.isBeforeOrEqualTime('08:50', '09:40')).toBe(true);
      expect(clockService.isBeforeOrEqualTime('09:40', '08:50')).toBe(false);
    });
  });
});
