import * as React from 'react';
import { Badge } from '../ui/badge';
import {
  Calculator,
  CheckCircle2,
  AlertTriangle,
  Info,
  Sparkles,
} from 'lucide-react';

interface SubjectAttendanceItem {
  subjectCode: string;
  subjectName: string;
  present: number;
  totalCounted: number;
  percentage: number;
}

interface BunkCalculatorProps {
  overallPresent: number;
  overallTotal: number;
  policyMinimum?: number;
  subjects?: SubjectAttendanceItem[];
}

export function calculateBunkMargin(
  present: number,
  total: number,
  targetPercentage: number
) {
  if (total === 0) {
    return {
      targetPercentage,
      currentPercentage: 100,
      canBunk: true,
      bunkCount: 0,
      requiredCount: 0,
      statusMessage: 'No lectures counted yet.',
    };
  }

  const currentPercentage = Math.round((present / total) * 1000) / 10;
  const targetRatio = targetPercentage / 100;

  if (currentPercentage >= targetPercentage) {
    // S <= (present / targetRatio) - total
    const rawBunk = present / targetRatio - total;
    const bunkCount = Math.floor(Math.max(0, rawBunk));
    return {
      targetPercentage,
      currentPercentage,
      canBunk: true,
      bunkCount,
      requiredCount: 0,
      statusMessage:
        bunkCount > 0
          ? `You can safely skip ${bunkCount} upcoming ${bunkCount === 1 ? 'lecture' : 'lectures'} without dropping below ${targetPercentage}%.`
          : `You are exactly on the boundary of ${targetPercentage}%. Attending upcoming lectures is recommended.`,
    };
  } else {
    // D >= (targetRatio * total - present) / (1 - targetRatio)
    const rawReq = (targetRatio * total - present) / (1 - targetRatio);
    const requiredCount = Math.ceil(Math.max(1, rawReq));
    return {
      targetPercentage,
      currentPercentage,
      canBunk: false,
      bunkCount: 0,
      requiredCount,
      statusMessage: `You must attend the next ${requiredCount} consecutive ${
        requiredCount === 1 ? 'lecture' : 'lectures'
      } to reach ${targetPercentage}%.`,
    };
  }
}

export function BunkCalculator({
  overallPresent,
  overallTotal,
  policyMinimum = 75,
  subjects = [],
}: BunkCalculatorProps) {
  const [targetPercentage, setTargetPercentage] = React.useState<number>(policyMinimum);

  const overallMargin = React.useMemo(() => {
    return calculateBunkMargin(overallPresent, overallTotal, targetPercentage);
  }, [overallPresent, overallTotal, targetPercentage]);

  return (
    <div className="bg-card border rounded-3xl p-5 sm:p-7 shadow-sm space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-primary/10 text-primary flex items-center justify-center font-bold shadow-sm">
            <Calculator className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-foreground tracking-tight">
                Attendance & Bunk Margin Planner
              </h3>
              <Badge variant="outline" className="text-[10px] text-primary border-primary/30 font-semibold">
                Bunk Calculator
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Calculate how many classes you can skip or must attend to meet your target
            </p>
          </div>
        </div>

        {/* Quick Target Presets */}
        <div className="flex items-center gap-1.5 self-start sm:self-auto">
          {[75, 80, 85].map((val) => (
            <button
              key={val}
              onClick={() => setTargetPercentage(val)}
              className={`text-xs px-2.5 py-1 rounded-xl font-medium transition-colors ${
                targetPercentage === val
                  ? 'bg-primary text-primary-foreground font-semibold shadow-sm'
                  : 'bg-muted/50 text-muted-foreground hover:text-foreground'
              }`}
            >
              {val}%
            </button>
          ))}
        </div>
      </div>

      {/* Target Percentage Slider */}
      <div className="p-4 bg-muted/20 border rounded-2xl space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-foreground flex items-center gap-1.5">
            <span>Target Attendance Goal:</span>
            <strong className="text-primary text-sm font-bold">{targetPercentage}%</strong>
          </span>
          <span className="text-muted-foreground text-[11px]">
            Institutional policy minimum: <strong>{policyMinimum}%</strong>
          </span>
        </div>

        <input
          type="range"
          min={50}
          max={95}
          step={1}
          value={targetPercentage}
          onChange={(e) => setTargetPercentage(Number(e.target.value))}
          aria-label="Target Attendance Percentage Slider"
          className="w-full h-2 bg-muted rounded-lg appearance-none cursor-pointer accent-primary"
        />

        <div className="flex justify-between text-[10px] text-muted-foreground font-mono">
          <span>50%</span>
          <span>75% (Policy)</span>
          <span>85%</span>
          <span>95%</span>
        </div>
      </div>

      {/* Hero Outcome Card */}
      <div
        className={`p-5 rounded-2xl border transition-all ${
          overallMargin.canBunk
            ? 'bg-emerald-500/10 border-emerald-500/30'
            : 'bg-destructive/10 border-destructive/30'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 shadow-sm ${
                overallMargin.canBunk
                  ? 'bg-emerald-500 text-white'
                  : 'bg-destructive text-white'
              }`}
            >
              {overallMargin.canBunk ? (
                <CheckCircle2 className="w-6 h-6" />
              ) : (
                <AlertTriangle className="w-6 h-6" />
              )}
            </div>

            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Overall Status at {targetPercentage}% Target
                </span>
                <Badge
                  variant={overallMargin.canBunk ? 'default' : 'destructive'}
                  className="text-[10px] font-semibold"
                >
                  {overallMargin.canBunk ? 'Surplus Available' : 'Deficit / Shortage'}
                </Badge>
              </div>

              <div className="text-lg sm:text-xl font-extrabold text-foreground tracking-tight">
                {overallMargin.canBunk ? (
                  overallMargin.bunkCount > 0 ? (
                    <span className="text-emerald-700 dark:text-emerald-400">
                      You can skip {overallMargin.bunkCount} more{' '}
                      {overallMargin.bunkCount === 1 ? 'lecture' : 'lectures'}
                    </span>
                  ) : (
                    <span>On the boundary ({overallMargin.currentPercentage}%)</span>
                  )
                ) : (
                  <span className="text-destructive">
                    Must attend next {overallMargin.requiredCount}{' '}
                    {overallMargin.requiredCount === 1 ? 'lecture' : 'lectures'}
                  </span>
                )}
              </div>

              <p className="text-xs text-muted-foreground leading-relaxed">
                {overallMargin.statusMessage}
              </p>
            </div>
          </div>

          <div className="shrink-0 p-3 bg-card border rounded-xl text-center min-w-[120px]">
            <div className="text-[10px] text-muted-foreground font-semibold uppercase">
              Current / Target
            </div>
            <div className="text-xl font-black text-foreground pt-0.5">
              {overallMargin.currentPercentage}%
            </div>
            <div className="text-[10px] text-muted-foreground">
              Goal: {targetPercentage}%
            </div>
          </div>
        </div>
      </div>

      {/* Per-Subject Bunk Margin Breakdown */}
      {subjects.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-foreground flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-primary" />
              <span>Subject-Specific Bunk Margins</span>
            </span>
            <span className="text-muted-foreground text-[11px]">
              Calculated against {targetPercentage}% goal
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {subjects.map((sub) => {
              const margin = calculateBunkMargin(
                sub.present,
                sub.totalCounted,
                targetPercentage
              );

              return (
                <div
                  key={sub.subjectCode}
                  className={`p-3.5 rounded-xl border bg-card transition-all ${
                    margin.canBunk ? 'border-border' : 'border-destructive/30 bg-destructive/[0.02]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="text-[10px] font-mono font-bold text-primary">
                        {sub.subjectCode}
                      </div>
                      <div className="text-xs font-bold text-foreground line-clamp-1">
                        {sub.subjectName}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span
                        className={`text-sm font-extrabold ${
                          margin.canBunk ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive'
                        }`}
                      >
                        {sub.percentage}%
                      </span>
                    </div>
                  </div>

                  <div className="mt-2.5 pt-2 border-t flex items-center justify-between text-[11px]">
                    <span className="text-muted-foreground">
                      {sub.present}/{sub.totalCounted} attended
                    </span>

                    {margin.canBunk ? (
                      <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                        {margin.bunkCount > 0
                          ? `Can skip ${margin.bunkCount}`
                          : 'On the line'}
                      </span>
                    ) : (
                      <span className="text-destructive font-semibold">
                        Need {margin.requiredCount} more
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Informational Footer */}
      <div className="p-3 bg-muted/30 rounded-xl flex items-start gap-2 text-[11px] text-muted-foreground">
        <Info className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
        <span>
          Bunk margins are calculated dynamically based on marked lectures in continuous evaluation. Leaving margin for unexpected illness or emergency is advised.
        </span>
      </div>
    </div>
  );
}
