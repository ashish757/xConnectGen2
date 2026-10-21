import { BatchGroup, CancelReason } from '@xconnect/contracts';

export const CALENDAR_DAY_CHECKER = 'CALENDAR_DAY_CHECKER';

export interface CalendarDayInfo {
  isHoliday: boolean;
  isShortened: boolean;
  shortenedAfterPeriod?: number;
  cancelReason?: CancelReason;
}

/**
 * Interface for checking if a calendar day is a holiday or shortened day.
 * As required by Task A5 / Part C: lecture generation checks this hook so that
 * lectures generated on holidays are created as CANCELLED with reason HOLIDAY.
 * Task A6 will implement the full CalendarDay model and provider.
 */
export interface ICalendarDayChecker {
  getCalendarDayInfo(
    date: string, // YYYY-MM-DD
    batchId: string,
    batchGroup: BatchGroup,
  ): Promise<CalendarDayInfo | null>;
}

export class DefaultCalendarDayChecker implements ICalendarDayChecker {
  async getCalendarDayInfo(
    _date: string,
    _batchId: string,
    _batchGroup: BatchGroup,
  ): Promise<CalendarDayInfo | null> {
    return null;
  }
}
