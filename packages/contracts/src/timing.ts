export interface DaySettingsConfig {
  firstLectureStart: string; // "HH:mm", e.g. "08:50"
  lectureMinutes: number; // e.g. 50
  breakAfterPeriod?: number; // e.g. 2
  breakMinutes?: number; // e.g. 10
  lunchMinutes: number; // e.g. 50
  lecturesPerDay: number; // e.g. 8
}

export const DEFAULT_DAY_SETTINGS: DaySettingsConfig = {
  firstLectureStart: '08:50',
  lectureMinutes: 50,
  breakAfterPeriod: 2,
  breakMinutes: 10,
  lunchMinutes: 50,
  lecturesPerDay: 8,
};

export interface PeriodTime {
  periodNumber: number;
  startTime: string; // "HH:mm"
  endTime: string; // "HH:mm"
  startMinutes: number; // minutes from midnight
  endMinutes: number; // minutes from midnight
}

/**
 * Pure function: calculates start and end clock times for a period.
 *
 * Period p starts at:
 * firstLectureStart
 * + (p - 1) * lectureMinutes
 * + (p > breakAfterPeriod ? breakMinutes : 0)
 * + (p > lunchAfterPeriod ? lunchMinutes : 0)
 * and lasts lectureMinutes.
 */
export function calculatePeriodTimes(
  periodNumber: number,
  settings: DaySettingsConfig,
  lunchAfterPeriod: number,
): PeriodTime {
  if (periodNumber < 1 || periodNumber > settings.lecturesPerDay) {
    throw new Error(
      `Period number ${periodNumber} is out of bounds (1 to ${settings.lecturesPerDay})`,
    );
  }

  const [startH, startM] = settings.firstLectureStart.split(':').map(Number);
  if (isNaN(startH) || isNaN(startM) || startH < 0 || startH > 23 || startM < 0 || startM > 59) {
    throw new Error(`Invalid firstLectureStart: ${settings.firstLectureStart}`);
  }

  const baseMinutes = startH * 60 + startM;

  const breakOffset =
    settings.breakAfterPeriod &&
    settings.breakMinutes &&
    periodNumber > settings.breakAfterPeriod
      ? settings.breakMinutes
      : 0;

  const lunchOffset =
    periodNumber > lunchAfterPeriod ? settings.lunchMinutes : 0;

  const startMinutes =
    baseMinutes +
    (periodNumber - 1) * settings.lectureMinutes +
    breakOffset +
    lunchOffset;

  const endMinutes = startMinutes + settings.lectureMinutes;

  if (endMinutes > 24 * 60) {
    throw new Error(
      `Computed day ends after midnight (endMinutes=${endMinutes})`,
    );
  }

  return {
    periodNumber,
    startTime: formatMinutesToHHmm(startMinutes),
    endTime: formatMinutesToHHmm(endMinutes),
    startMinutes,
    endMinutes,
  };
}

export function calculateAllPeriodTimes(
  settings: DaySettingsConfig,
  lunchAfterPeriod: number,
): PeriodTime[] {
  const periods: PeriodTime[] = [];
  for (let p = 1; p <= settings.lecturesPerDay; p++) {
    periods.push(calculatePeriodTimes(p, settings, lunchAfterPeriod));
  }
  return periods;
}

export function formatMinutesToHHmm(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60) % 24;
  const m = totalMinutes % 60;
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
}

export function parseHHmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Checks whether two time windows [startA, endA) and [startB, endB) overlap.
 */
export function doIntervalsOverlap(
  startA: number,
  endA: number,
  startB: number,
  endB: number,
): boolean {
  return Math.max(startA, startB) < Math.min(endA, endB);
}
