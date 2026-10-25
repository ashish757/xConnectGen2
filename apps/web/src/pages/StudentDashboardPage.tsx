import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useListStudentQuizzesQuery,
  useStartStudentQuizMutation,
  useGetStudentAttendanceSummaryQuery,
  useGetStudentTimetableQuery,
} from '../api/apiSlice';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { Alert, AlertDescription } from '../components/ui/alert';
import { StudentQuizTakingModal } from '../components/quiz/StudentQuizTakingModal';
import { StudentNavbar } from '../components/layout/StudentNavbar';
import {
  GraduationCap,
  Calendar,
  Clock,
  Play,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Radio,
  MapPin,
  AlertTriangle,
} from 'lucide-react';

function formatIsoDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getMonday(d: Date): Date {
  const date = new Date(d);
  const day = date.getDay();
  const diff = date.getDate() - day + (day === 0 ? -6 : 1);
  date.setDate(diff);
  date.setHours(0, 0, 0, 0);
  return date;
}

interface CircularProgressProps {
  value: number;
  size?: number;
  strokeWidth?: number;
  colorClass?: string;
  showText?: boolean;
}

function CircularProgress({
  value,
  size = 86,
  strokeWidth = 8,
  colorClass = 'text-primary',
  showText = false,
}: CircularProgressProps) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(100, Math.max(0, value));
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-muted/30"
          fill="none"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          className={`${colorClass} transition-all duration-700 ease-out`}
          fill="none"
        />
      </svg>
      {showText && (
        <span className="absolute font-bold text-xs text-foreground/85">
          {Math.round(clamped)}%
        </span>
      )}
    </div>
  );
}

export function StudentDashboardPage() {
  const navigate = useNavigate();

  // Real-time clock for schedules and countdowns
  const [currentTime, setCurrentTime] = React.useState<Date>(new Date());
  React.useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);

  const todayIsoStr = React.useMemo(() => formatIsoDate(currentTime), [currentTime]);
  const currentMondayStr = React.useMemo(
    () => formatIsoDate(getMonday(currentTime)),
    [currentTime],
  );

  const dayOfWeekName = React.useMemo(() => {
    return currentTime.toLocaleDateString('en-US', { weekday: 'long' });
  }, [currentTime]);

  const formattedDateStr = React.useMemo(() => {
    return currentTime.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  }, [currentTime]);

  // Queries
  const { data: quizzes } = useListStudentQuizzesQuery(
    undefined,
    { pollingInterval: 15000 },
  );
  const { data: timetableData, isLoading: isLoadingTimetable } =
    useGetStudentTimetableQuery({ weekStart: currentMondayStr });
  const { data: attendanceSummary, isLoading: isLoadingAttendance } =
    useGetStudentAttendanceSummaryQuery();

  // Quiz Taking Modal State
  const [takingQuizId, setTakingQuizId] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [startQuiz, { isLoading: isStarting }] = useStartStudentQuizMutation();

  const handleStartUrgentQuiz = async (quizId: string) => {
    setActionError(null);
    try {
      await startQuiz(quizId).unwrap();
      setTakingQuizId(quizId);
    } catch (err: any) {
      setActionError(
        err?.data?.message || err?.message || 'Failed to start quiz session.',
      );
    }
  };

  // 1. Upcoming Quiz within next 30 minutes or Live right now (and not yet submitted)
  const urgentQuiz = React.useMemo(() => {
    if (!Array.isArray(quizzes)) return null;
    const nowMs = currentTime.getTime();

    // Priority 1: Currently LIVE quiz that is not submitted
    const live = quizzes.find(
      (q) => q.derivedState === 'LIVE' && q.attemptStatus !== 'SUBMITTED',
    );
    if (live) return { quiz: live, isLiveNow: true, minutesUntilStart: 0 };

    // Priority 2: SCHEDULED quiz starting within next 30 minutes
    const upcoming30Min = quizzes.find((q) => {
      if (q.derivedState !== 'SCHEDULED' || q.attemptStatus === 'SUBMITTED') {
        return false;
      }
      const startMs = new Date(q.startsAt).getTime();
      const diffMs = startMs - nowMs;
      return diffMs > 0 && diffMs <= 1800000;
    });

    if (upcoming30Min) {
      const startMs = new Date(upcoming30Min.startsAt).getTime();
      const mins = Math.max(1, Math.ceil((startMs - nowMs) / 60000));
      return { quiz: upcoming30Min, isLiveNow: false, minutesUntilStart: mins };
    }

    return null;
  }, [quizzes, currentTime]);

  // 2. Today's Lectures from Timetable
  const todayLectures = React.useMemo(() => {
    if (!timetableData?.lectures) return [];
    return timetableData.lectures
      .filter((lec) => lec.date === todayIsoStr && lec.status !== 'CANCELLED')
      .sort((a, b) => a.periodNumber - b.periodNumber);
  }, [timetableData, todayIsoStr]);

  const formatTimeSlot = (startsAt: string, endsAt: string) => {
    try {
      const s = new Date(startsAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
      const e = new Date(endsAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
      return `${s} - ${e}`;
    } catch {
      return '';
    }
  };

  const overallPct = Math.round(attendanceSummary?.overallPercentage ?? 0);
  const isBelowMin = attendanceSummary?.belowMinimum ?? false;

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <StudentNavbar currentTab="dashboard" />

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-8 space-y-6 pb-24 md:pb-8">
        {/* Desktop Header: shown only on desktop since mobile header is in StudentNavbar */}
        <div className="hidden md:flex items-center justify-between pb-2">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-full bg-primary/10 border-2 border-primary/20 flex items-center justify-center text-primary shrink-0">
              <GraduationCap className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-foreground/85 tracking-tight">
                Academic Dashboard
              </h1>
              <p className="text-xs font-semibold text-muted-foreground">
                {formattedDateStr}
              </p>
            </div>
          </div>
        </div>

        {/* Global Error Banner */}
        {actionError && (
          <Alert variant="destructive" className="border-2 border-destructive bg-destructive/10">
            <AlertCircle className="w-5 h-5" />
            <AlertDescription className="text-xs font-semibold ml-2">
              {actionError}
            </AlertDescription>
          </Alert>
        )}

        {/* =========================================================================
            SECTION 1: UPCOMING QUIZ WITHIN 30 MINUTES (OR LIVE NOW)
            If none, simply renders null (completely blank, no placeholder).
           ========================================================================= */}
        {urgentQuiz && (
          <div
            className={`border-2 rounded-2xl p-5 sm:p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 transition-all ${
              urgentQuiz.isLiveNow
                ? 'border-rose-500 bg-rose-500/[0.04]'
                : 'border-amber-500 bg-amber-500/[0.04]'
            }`}
          >
            <div className="space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                {urgentQuiz.isLiveNow ? (
                  <Badge className="bg-rose-600 text-white border-transparent text-xs font-bold px-2.5 py-0.5 flex items-center gap-1.5 animate-pulse">
                    <Radio className="w-3 h-3 animate-ping" />
                    <span>QUIZ IS LIVE NOW</span>
                  </Badge>
                ) : (
                  <Badge className="bg-amber-500 text-white border-transparent text-xs font-bold px-2.5 py-0.5 flex items-center gap-1.5">
                    <Clock className="w-3 h-3" />
                    <span>STARTS IN ~{urgentQuiz.minutesUntilStart} MIN</span>
                  </Badge>
                )}
                <span className="text-xs font-bold text-muted-foreground font-mono">
                  {urgentQuiz.quiz.subjectCode || 'Quiz'}
                </span>
              </div>

              <div>
                <h2 className="text-lg sm:text-xl font-bold text-foreground/85 tracking-tight">
                  {urgentQuiz.quiz.title}
                </h2>
                {urgentQuiz.quiz.subjectName && (
                  <p className="text-xs font-semibold text-muted-foreground">
                    {urgentQuiz.quiz.subjectName}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-3 text-xs font-semibold text-muted-foreground flex-wrap">
                <span>{urgentQuiz.quiz.durationMinutes} mins</span>
                <span>•</span>
                <span>{urgentQuiz.quiz.questionCount ?? 0} Qs</span>
                <span>•</span>
                <span>
                  Opens{' '}
                  {new Date(urgentQuiz.quiz.startsAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            </div>

            <div className="w-full md:w-auto shrink-0">
              {urgentQuiz.isLiveNow ? (
                <Button
                  onClick={() => handleStartUrgentQuiz(urgentQuiz.quiz.id)}
                  disabled={isStarting}
                  className="w-full md:w-auto bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs px-5 py-2.5 gap-2 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-white" />
                  <span>
                    {urgentQuiz.quiz.attemptStatus === 'IN_PROGRESS'
                      ? 'Resume Quiz'
                      : 'Start Live Quiz Now'}
                  </span>
                </Button>
              ) : (
                <Button
                  variant="outline"
                  onClick={() => navigate('/student/quizzes')}
                  className="w-full md:w-auto border-2 border-amber-500/80 font-bold text-xs px-4 py-2 gap-1.5 cursor-pointer hover:bg-amber-500/10"
                >
                  <Clock className="w-3.5 h-3.5 text-amber-500" />
                  <span>View Quizzes</span>
                </Button>
              )}
            </div>
          </div>
        )}

        {/* =========================================================================
            SECTION 2: TOTAL ATTENDANCE (CIRCULAR PROGRESS GAUGE AS PER REFERENCE)
           ========================================================================= */}
        {isLoadingAttendance ? (
          <div className="p-8 text-center border-2 border-border rounded-3xl bg-card flex flex-col items-center gap-2 text-muted-foreground">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
            <span className="text-xs font-semibold">Loading attendance...</span>
          </div>
        ) : attendanceSummary ? (
          <div className="space-y-4">
            {/* Primary Attendance Card matching reference */}
            <div className="border-2 border-border rounded-3xl bg-card p-6 sm:p-7 flex items-center justify-between gap-4">
              <div className="space-y-2">
                <span className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  TOTAL ATTENDANCE
                </span>
                <div className="flex items-baseline gap-2.5">
                  <span className="text-4xl sm:text-5xl font-bold text-foreground/85 tracking-tight">
                    {overallPct}%
                  </span>
                </div>
                <div className="flex items-center gap-2 pt-0.5">
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${
                      isBelowMin ? 'bg-destructive animate-pulse' : 'bg-emerald-500'
                    }`}
                  />
                  <span className="text-xs font-semibold text-muted-foreground">
                    {isBelowMin ? 'Below 75% requirement' : 'Good standing'}
                  </span>
                </div>
              </div>

              {/* Creative Circular Progress Gauge */}
              <div className="shrink-0 flex items-center justify-center">
                <CircularProgress
                  value={overallPct}
                  size={84}
                  strokeWidth={9}
                  colorClass={isBelowMin ? 'text-destructive' : 'text-primary'}
                />
              </div>
            </div>

            {/* Creative Subject Attendance Breakdown (Cards with mini circular meters) */}
            {attendanceSummary.subjects.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {attendanceSummary.subjects.map((sub) => {
                  const pct = Math.round(sub.percentage);
                  const isBelow = sub.belowMinimum;

                  return (
                    <div
                      key={sub.subjectCode}
                      className="border-2 border-border rounded-2xl p-4 bg-card flex items-center justify-between gap-3 hover:border-foreground/30 transition-colors"
                    >
                      <div className="space-y-1 min-w-0">
                        <span className="font-mono text-xs font-bold text-primary block truncate">
                          {sub.subjectCode}
                        </span>
                        <h4 className="text-xs font-semibold text-foreground/85 leading-snug truncate">
                          {sub.subjectName}
                        </h4>
                        <p className="text-[11px] font-medium text-muted-foreground">
                          {sub.present}/{sub.totalCounted} Attended
                        </p>
                      </div>

                      <div className="shrink-0">
                        <CircularProgress
                          value={pct}
                          size={46}
                          strokeWidth={4.5}
                          showText={true}
                          colorClass={isBelow ? 'text-destructive' : 'text-emerald-500'}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : null}

        {/* =========================================================================
            SECTION 3: TODAY'S CLASS SCHEDULE (MATCHING REFERENCE EMPTY/FILLED STATE)
           ========================================================================= */}
        <section className="border-2 border-border rounded-3xl bg-card p-5 sm:p-7 space-y-5">
          {/* Section Header with Day Badge */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Calendar className="w-5 h-5 text-primary" />
              <h2 className="text-lg sm:text-xl font-bold text-foreground/85 tracking-tight">
                Today's Class Schedule
              </h2>
            </div>

            <Badge
              variant="outline"
              className="text-xs font-semibold px-3 py-1 rounded-full border-border bg-muted/50 text-muted-foreground"
            >
              {dayOfWeekName}
            </Badge>
          </div>

          {isLoadingTimetable ? (
            <div className="p-8 text-center flex flex-col items-center gap-2 text-muted-foreground">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
              <span className="text-xs font-semibold">Loading schedule...</span>
            </div>
          ) : todayLectures.length === 0 ? (
            /* Reference Empty State (Dashed card with circular icon, text, and pill button) */
            <div className="border-2 border-dashed border-border/80 rounded-2xl p-6 sm:p-8 flex flex-col items-center text-center space-y-3.5 bg-muted/20">
              <div className="w-12 h-12 rounded-full bg-primary/10 text-primary flex items-center justify-center">
                <Calendar className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-foreground/85">
                  No Lectures Scheduled for Today
                </h3>
                <p className="text-xs text-muted-foreground max-w-xs mx-auto">
                  You have no classes scheduled today. Check the weekly timetable to view upcoming days.
                </p>
              </div>
              <Button
                onClick={() => navigate('/student/timetable')}
                className="rounded-full bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-xs px-5 py-2.5 gap-2 cursor-pointer"
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Weekly Timetable</span>
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {todayLectures.map((lec) => {
                const nowMs = currentTime.getTime();
                const startMs = new Date(lec.startsAt).getTime();
                const endMs = new Date(lec.endsAt).getTime();
                const isInSession = nowMs >= startMs && nowMs <= endMs;
                const isCompleted = nowMs > endMs;

                return (
                  <div
                    key={lec.lectureId}
                    className={`border-2 rounded-2xl p-4 bg-background flex flex-col justify-between space-y-3 transition-all ${
                      isInSession
                        ? 'border-primary ring-1 ring-primary/40 bg-primary/[0.02]'
                        : 'border-border hover:border-foreground/30'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <Badge
                          variant="outline"
                          className="font-bold text-[11px] border-border bg-muted/40"
                        >
                          Period {lec.periodNumber}
                        </Badge>

                        {isInSession ? (
                          <Badge className="bg-emerald-500 text-white border-transparent text-[11px] font-bold px-2 py-0.5 animate-pulse">
                            In Session
                          </Badge>
                        ) : isCompleted ? (
                          <span className="text-[11px] font-semibold text-muted-foreground">
                            Completed
                          </span>
                        ) : (
                          <span className="text-[11px] font-semibold text-primary">
                            Upcoming
                          </span>
                        )}
                      </div>

                      <div>
                        <h4 className="text-sm font-semibold text-foreground/85 leading-snug">
                          {lec.subjectCode} — {lec.subjectName}
                        </h4>
                        <p className="text-xs font-medium text-muted-foreground mt-0.5">
                          {lec.teacherName}
                        </p>
                      </div>

                      <div className="flex items-center gap-3 text-xs font-semibold text-muted-foreground pt-0.5">
                        <span className="flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-primary shrink-0" />
                          <span>{formatTimeSlot(lec.startsAt, lec.endsAt)}</span>
                        </span>

                        <span className="flex items-center gap-1 truncate">
                          <MapPin className="w-3.5 h-3.5 text-primary shrink-0" />
                          <span className="truncate">
                            {lec.roomLabel || lec.room || 'TBA'}
                          </span>
                        </span>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-border flex items-center justify-between text-xs">
                      <span className="text-muted-foreground font-semibold">Attendance</span>
                      {lec.attendanceStatus === 'PRESENT' ? (
                        <Badge
                          variant="outline"
                          className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/40 text-[11px] font-bold gap-1"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Present</span>
                        </Badge>
                      ) : lec.attendanceStatus === 'ABSENT' ? (
                        <Badge
                          variant="outline"
                          className="bg-destructive/10 text-destructive border-destructive/40 text-[11px] font-bold gap-1"
                        >
                          <AlertTriangle className="w-3 h-3" />
                          <span>Absent</span>
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground font-medium text-[11px]">
                          Unmarked
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Quiz Taking Modal */}
        {takingQuizId && (
          <StudentQuizTakingModal
            isOpen={!!takingQuizId}
            quizId={takingQuizId}
            onClose={() => setTakingQuizId(null)}
          />
        )}
      </main>
    </div>
  );
}
