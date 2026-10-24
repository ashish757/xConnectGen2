export interface ShortBreakConfig {
  afterPeriod: number; // period number after which this break occurs (1 to lecturesPerDay - 1)
  durationMinutes: number; // length in minutes
  label?: string; // optional label, e.g. "Tea Break"
}

export interface DaySettingsConfig {
  firstLectureStart: string; // "HH:mm", e.g. "08:50"
  lectureMinutes: number; // e.g. 50
  lunchMinutes: number; // e.g. 50
  lecturesPerDay: number; // e.g. 8
  shortBreaks: ShortBreakConfig[]; // generalized list of short breaks
  /** @deprecated use shortBreaks */
  breakAfterPeriod?: number; // e.g. 2
  /** @deprecated use shortBreaks */
  breakMinutes?: number; // e.g. 10
}

export const DEFAULT_DAY_SETTINGS: DaySettingsConfig = {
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

export interface PeriodTime {
  periodNumber: number;
  startTime: string; // "HH:mm"
  endTime: string; // "HH:mm"
  startMinutes: number; // minutes from midnight
  endMinutes: number; // minutes from midnight
}

/**
 * Validates day settings and lunchAfterPeriod compatibility.
 * Checks:
 * - break periods are unique and between 1 and lecturesPerDay - 1
 * - timetable's lunch position may not equal a short break period
 * - break duration is greater than 0
 */
export function validateDaySettings(
  settings: DaySettingsConfig,
  lunchAfterPeriod?: number,
): void {
  const breaks = settings.shortBreaks || [];
  const seenPeriods = new Set<number>();

  for (const b of breaks) {
    if (b.afterPeriod < 1 || b.afterPeriod >= settings.lecturesPerDay) {
      throw new Error(
        `Short break afterPeriod ${b.afterPeriod} is invalid; must be between 1 and ${settings.lecturesPerDay - 1}`,
      );
    }
    if (b.durationMinutes <= 0) {
      throw new Error(
        `Short break duration must be positive (received ${b.durationMinutes})`,
      );
    }
    if (seenPeriods.has(b.afterPeriod)) {
      throw new Error(
        `Duplicate short break configured after period ${b.afterPeriod}`,
      );
    }
    seenPeriods.add(b.afterPeriod);

    if (lunchAfterPeriod !== undefined && b.afterPeriod === lunchAfterPeriod) {
      throw new Error(
        `Timetable lunch position (${lunchAfterPeriod}) cannot equal short break position (${b.afterPeriod})`,
      );
    }
  }

  if (lunchAfterPeriod !== undefined) {
    if (lunchAfterPeriod < 1 || lunchAfterPeriod >= settings.lecturesPerDay) {
      throw new Error(
        `lunchAfterPeriod ${lunchAfterPeriod} is out of bounds (1 to ${settings.lecturesPerDay - 1})`,
      );
    }
  }
}

/**
 * Pure function: calculates start and end clock times for a period.
 *
 * Period p starts at:
 * firstLectureStart
 * + (p - 1) * lectureMinutes
 * + sum of the short breaks that follow earlier periods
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

  // Sum of short breaks that occur before periodNumber
  let shortBreaksOffset = 0;
  if (settings.shortBreaks && Array.isArray(settings.shortBreaks) && settings.shortBreaks.length > 0) {
    for (const b of settings.shortBreaks) {
      if (periodNumber > b.afterPeriod) {
        shortBreaksOffset += b.durationMinutes;
      }
    }
  } else if (settings.breakAfterPeriod && settings.breakMinutes) {
    if (periodNumber > settings.breakAfterPeriod) {
      shortBreaksOffset += settings.breakMinutes;
    }
  }

  const lunchOffset =
    periodNumber > lunchAfterPeriod ? settings.lunchMinutes : 0;

  const startMinutes =
    baseMinutes +
    (periodNumber - 1) * settings.lectureMinutes +
    shortBreaksOffset +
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
