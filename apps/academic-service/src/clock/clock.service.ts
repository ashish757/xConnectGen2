import { Injectable } from '@nestjs/common';
import { DateTime } from 'luxon';

export const IST_TIMEZONE = 'Asia/Kolkata';

@Injectable()
export class ClockService {
  readonly timezone = IST_TIMEZONE;

  /**
   * Returns the current instant as a UTC JavaScript Date object.
   */
  now(): Date {
    return new Date();
  }

  /**
   * Returns the current DateTime positioned in Asia/Kolkata timezone.
   */
  nowIst(): DateTime {
    return DateTime.now().setZone(this.timezone);
  }

  /**
   * Returns current calendar day in Asia/Kolkata as 'YYYY-MM-DD'.
   */
  todayIst(): string {
    return this.nowIst().toFormat('yyyy-MM-dd');
  }

  /**
   * Converts a Date or ISO string into an Asia/Kolkata DateTime.
   */
  toIst(instant: Date | string): DateTime {
    if (instant instanceof Date) {
      return DateTime.fromJSDate(instant).setZone(this.timezone);
    }
    return DateTime.fromISO(instant).setZone(this.timezone);
  }

  /**
   * Converts an IST calendar date string 'YYYY-MM-DD' to the UTC range for that entire day.
   * IST is UTC+05:30.
   * e.g. 2026-10-21 starts at 2026-10-20T18:30:00.000Z and ends at 2026-10-21T18:29:59.999Z.
   */
  calendarDayToUtcRange(calendarDay: string): { startUtc: Date; endUtc: Date } {
    const startIst = DateTime.fromISO(calendarDay, { zone: this.timezone }).startOf('day');
    const endIst = DateTime.fromISO(calendarDay, { zone: this.timezone }).endOf('day');

    return {
      startUtc: startIst.toJSDate(),
      endUtc: endIst.toJSDate(),
    };
  }

  /**
   * Converts an IST calendar date string 'YYYY-MM-DD' and 'HH:MM' time to a UTC Date instant.
   * e.g. '2026-10-21' and '08:50' IST converts to '2026-10-21T03:20:00.000Z'.
   */
  istTimeToUtcInstant(calendarDate: string, timeStr: string): Date {
    const trimmedTime = timeStr.trim();
    const dt = DateTime.fromISO(`${calendarDate}T${trimmedTime}:00`, { zone: this.timezone });
    return dt.toJSDate();
  }

  /**
   * Converts 'HH:MM' 24-hour time to minutes from midnight (0 to 1439).
   */
  timeToMinutes(timeStr: string): number {
    const parts = timeStr.trim().split(':');
    if (parts.length !== 2) {
      throw new Error(`Invalid time format: ${timeStr}`);
    }
    const hours = parseInt(parts[0], 10);
    const minutes = parseInt(parts[1], 10);
    if (isNaN(hours) || isNaN(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
      throw new Error(`Invalid time values: ${timeStr}`);
    }
    return hours * 60 + minutes;
  }

  /**
   * Returns true if time1 is strictly before time2.
   */
  isBeforeTime(time1: string, time2: string): boolean {
    return this.timeToMinutes(time1) < this.timeToMinutes(time2);
  }

  /**
   * Returns true if time1 is before or equal to time2.
   */
  isBeforeOrEqualTime(time1: string, time2: string): boolean {
    return this.timeToMinutes(time1) <= this.timeToMinutes(time2);
  }
}
