export interface AttendanceCounts {
  present: number;
  absent: number;
  exempt: number;
  leave: number;
}

export interface AttendancePolicyConfig {
  exemptExcludedFromTotal: boolean;
  leaveCountsAsPresent: boolean;
  minimumPercentage: number;
}

export interface PercentageCalculationResult {
  totalCounted: number;
  effectivePresent: number;
  percentage: number;
  belowMinimum: boolean;
}

/**
 * Pure calculation function for student attendance percentages based on policy settings.
 *
 * Rules:
 * - Unmarked and cancelled lectures are never included in counts.
 * - When exemptExcludedFromTotal is true, EXEMPT is excluded from the denominator.
 * - When exemptExcludedFromTotal is false, EXEMPT is included in the denominator (like absent).
 * - When leaveCountsAsPresent is true, LEAVE is counted in effectivePresent.
 * - When leaveCountsAsPresent is false, LEAVE is included only in the denominator (like absent).
 * - When totalCounted is 0, percentage is 100.0 and belowMinimum is false.
 * - Percentage is rounded to 2 decimal places.
 * - belowMinimum is true when percentage < minimumPercentage.
 */
export function calculateAttendancePercentage(
  counts: AttendanceCounts,
  policy: AttendancePolicyConfig,
): PercentageCalculationResult {
  const present = Math.max(0, counts.present || 0);
  const absent = Math.max(0, counts.absent || 0);
  const exempt = Math.max(0, counts.exempt || 0);
  const leave = Math.max(0, counts.leave || 0);

  const effectivePresent = present + (policy.leaveCountsAsPresent ? leave : 0);
  const totalCounted =
    present + absent + leave + (policy.exemptExcludedFromTotal ? 0 : exempt);

  if (totalCounted === 0) {
    return {
      totalCounted: 0,
      effectivePresent: 0,
      percentage: 100.0,
      belowMinimum: false,
    };
  }

  const rawPercentage = (effectivePresent / totalCounted) * 100;
  const percentage = Math.round(rawPercentage * 100) / 100;
  const belowMinimum = percentage < policy.minimumPercentage;

  return {
    totalCounted,
    effectivePresent,
    percentage,
    belowMinimum,
  };
}
