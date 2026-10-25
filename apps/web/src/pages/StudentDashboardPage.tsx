import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useListStudentQuizzesQuery,
  useStartStudentQuizMutation,
  useGetStudentAttendanceSummaryQuery,
  useGetStudentTimetableQuery,
  useGetStudentProfileQuery,
} from '../api/apiSlice';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { Alert, AlertDescription } from '../components/ui/alert';
import { StudentQuizTakingModal } from '../components/quiz/StudentQuizTakingModal';
import { StudentNavbar } from '../components/layout/StudentNavbar';
import {
  Calendar,
  Clock,
  Play,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowRight,
  Radio,
  BookOpen,
  MapPin,
  Percent,
  AlertTriangle,
  Coffee,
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

  // Queries
  const { data: profile } = useGetStudentProfileQuery();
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
      // Greater than 0 and less than or equal to 30 minutes (30 * 60 * 1000 = 1,800,000 ms)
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

  const studentName = profile?.name || 'Student';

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

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <StudentNavbar currentTab="dashboard" />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Welcome Greeting Banner */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b-2 border-border pb-6">
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-bold text-foreground/90 tracking-tight">
              Welcome back, {studentName}
            </h1>
            <p className="text-sm font-semibold text-muted-foreground">
              {profile?.admissionNumber && (
                <span className="font-mono text-foreground mr-2 font-bold">
                  {profile.admissionNumber}
                </span>
              )}
              {profile?.batch?.code && <span>Batch {profile.batch.code} • </span>}
              <span>Academic Dashboard</span>
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Badge
              variant="outline"
              className="text-xs font-bold px-3 py-1.5 border-2 border-border bg-card text-foreground flex items-center gap-2"
            >
              <Calendar className="w-3.5 h-3.5 text-primary" />
              <span>
                {currentTime.toLocaleDateString('en-US', {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                })}
              </span>
            </Badge>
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
            CRITICAL REQUIREMENT:
            "show the user of any upcoming quiz that is going to be live within next
             30 minutes on the top. Below it, just below it, and if there is no quiz
             coming up, just simply show nothing. Don't show a placeholder like there
             is no quiz coming up, just keep it blank."
           ========================================================================= */}
        {urgentQuiz && (
          <div
            className={`border-2 rounded-2xl p-6 sm:p-7 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 transition-all ${
              urgentQuiz.isLiveNow
                ? 'border-rose-500 bg-rose-500/[0.04]'
                : 'border-amber-500 bg-amber-500/[0.04]'
            }`}
          >
            <div className="space-y-3">
              <div className="flex items-center gap-2.5 flex-wrap">
                {urgentQuiz.isLiveNow ? (
                  <Badge className="bg-rose-600 text-white border-transparent text-xs font-bold px-3 py-1 flex items-center gap-1.5 animate-pulse">
                    <Radio className="w-3.5 h-3.5 animate-ping" />
                    <span>QUIZ IS LIVE NOW</span>
                  </Badge>
                ) : (
                  <Badge className="bg-amber-500 text-white border-transparent text-xs font-bold px-3 py-1 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    <span>STARTS IN ~{urgentQuiz.minutesUntilStart} MINUTES</span>
                  </Badge>
                )}

                <span className="text-xs font-bold text-muted-foreground font-mono">
                  {urgentQuiz.quiz.subjectCode || 'General Evaluation'}
                </span>
              </div>

              <div>
                <h2 className="text-xl sm:text-2xl font-bold text-foreground/90 tracking-tight">
                  {urgentQuiz.quiz.title}
                </h2>
                {urgentQuiz.quiz.subjectName && (
                  <p className="text-xs sm:text-sm font-semibold text-muted-foreground mt-0.5">
                    {urgentQuiz.quiz.subjectName}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-4 text-xs font-semibold text-muted-foreground flex-wrap pt-1">
                <span className="flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-primary" />
                  <span>Duration: {urgentQuiz.quiz.durationMinutes} minutes</span>
                </span>
                <span>•</span>
                <span className="flex items-center gap-1">
                  <BookOpen className="w-3.5 h-3.5 text-primary" />
                  <span>{urgentQuiz.quiz.questionCount ?? 0} Questions</span>
                </span>
                <span>•</span>
                <span>
                  Opens:{' '}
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
                  className="w-full md:w-auto bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm px-6 py-5 gap-2 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-white" />
                  <span>
                    {urgentQuiz.quiz.attemptStatus === 'IN_PROGRESS'
                      ? 'Resume Live Quiz'
                      : 'Start Live Quiz Now'}
                  </span>
                </Button>
              ) : (
                <Button
                  variant="outline"
                  onClick={() => navigate('/student/quizzes')}
                  className="w-full md:w-auto border-2 border-amber-500/80 font-bold text-xs px-5 py-5 gap-1.5 cursor-pointer hover:bg-amber-500/10"
                >
                  <Clock className="w-4 h-4 text-amber-500" />
                  <span>View in Quizzes</span>
                </Button>
              )}
            </div>
          </div>
        )}

        {/* =========================================================================
            SECTION 2: TODAY'S SCHEDULE
            "and I think above the attendance also there could be his today's schedule,
             right? So if there is a quiz going to be live, first it will be shown that,
             then his today's schedule, then his attendance summary."
           ========================================================================= */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <h2 className="text-xl sm:text-2xl font-bold text-foreground/90 tracking-tight flex items-center gap-2">
                <Calendar className="w-5 h-5 text-primary" />
                <span>Today's Class Schedule</span>
              </h2>
              <p className="text-xs sm:text-sm font-medium text-muted-foreground">
                Your assigned lecture periods, timings, rooms, and attendance state for today
              </p>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/student/timetable')}
              className="gap-1.5 text-xs font-bold border-2 border-border hover:bg-muted cursor-pointer"
            >
              <span>Weekly Timetable</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          </div>

          {isLoadingTimetable ? (
            <div className="p-10 text-center border-2 border-border rounded-2xl bg-card flex flex-col items-center gap-2 text-muted-foreground">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
              <span className="text-xs font-bold">Loading today's schedule...</span>
            </div>
          ) : todayLectures.length === 0 ? (
            <div className="p-8 text-center border-2 border-border rounded-2xl bg-card space-y-2">
              <div className="inline-flex p-3 rounded-2xl bg-primary/10 text-primary mb-1">
                <Coffee className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-foreground">
                No Lectures Scheduled for Today
              </h3>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                You have no classes scheduled today. Check the weekly timetable to view upcoming days.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {todayLectures.map((lec) => {
                const nowMs = currentTime.getTime();
                const startMs = new Date(lec.startsAt).getTime();
                const endMs = new Date(lec.endsAt).getTime();
                const isInSession = nowMs >= startMs && nowMs <= endMs;
                const isCompleted = nowMs > endMs;

                return (
                  <div
                    key={lec.lectureId}
                    className={`border-2 rounded-2xl p-5 bg-card flex flex-col justify-between space-y-3.5 transition-all ${
                      isInSession
                        ? 'border-primary ring-1 ring-primary bg-primary/[0.03]'
                        : 'border-border hover:border-foreground/30'
                    }`}
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <Badge
                          variant="outline"
                          className="font-bold text-xs border-2 border-border bg-muted/40"
                        >
                          Period {lec.periodNumber}
                        </Badge>

                        {isInSession ? (
                          <Badge className="bg-emerald-500 text-white border-transparent text-xs font-bold px-2.5 py-0.5 animate-pulse">
                            In Session
                          </Badge>
                        ) : isCompleted ? (
                          <span className="text-xs font-bold text-muted-foreground">
                            Completed
                          </span>
                        ) : (
                          <span className="text-xs font-semibold text-primary">
                            Upcoming
                          </span>
                        )}
                      </div>

                      <div>
                        <h4 className="text-base font-bold text-foreground leading-snug">
                          {lec.subjectCode} — {lec.subjectName}
                        </h4>
                        <p className="text-xs font-medium text-muted-foreground mt-0.5">
                          Faculty: {lec.teacherName}
                        </p>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs font-semibold text-muted-foreground pt-1">
                        <span className="flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-primary shrink-0" />
                          <span>{formatTimeSlot(lec.startsAt, lec.endsAt)}</span>
                        </span>

                        <span className="flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-primary shrink-0" />
                          <span className="truncate">
                            {lec.roomLabel || lec.room || 'Room TBA'}
                          </span>
                        </span>
                      </div>
                    </div>

                    {/* Attendance Marked Status for this lecture */}
                    <div className="pt-2 border-t border-border flex items-center justify-between text-xs">
                      <span className="text-muted-foreground font-semibold">Attendance:</span>
                      {lec.attendanceStatus === 'PRESENT' ? (
                        <Badge
                          variant="outline"
                          className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/40 text-xs font-bold gap-1"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Present</span>
                        </Badge>
                      ) : lec.attendanceStatus === 'ABSENT' ? (
                        <Badge
                          variant="outline"
                          className="bg-destructive/10 text-destructive border-destructive/40 text-xs font-bold gap-1"
                        >
                          <AlertTriangle className="w-3 h-3" />
                          <span>Absent</span>
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground font-medium text-[11px]">
                          Pending / Unmarked
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* =========================================================================
            SECTION 3: ATTENDANCE SUMMARY (PERCENTAGES ONLY)
            "then his attendance summary. By summary I just mean the percentages."
           ========================================================================= */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <h2 className="text-xl sm:text-2xl font-bold text-foreground/90 tracking-tight flex items-center gap-2">
                <Percent className="w-5 h-5 text-primary" />
                <span>Attendance Summary</span>
              </h2>
              <p className="text-xs sm:text-sm font-medium text-muted-foreground">
                Overall standing and subject-wise attendance percentages
              </p>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/student/attendance')}
              className="gap-1.5 text-xs font-bold border-2 border-border hover:bg-muted cursor-pointer"
            >
              <span>Full Attendance Details</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          </div>

          {isLoadingAttendance ? (
            <div className="p-10 text-center border-2 border-border rounded-2xl bg-card flex flex-col items-center gap-2 text-muted-foreground">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
              <span className="text-xs font-bold">Calculating attendance percentages...</span>
            </div>
          ) : attendanceSummary ? (
            <div className="space-y-5">
              {/* Overall Attendance Stat Card */}
              <div className="border-2 border-border rounded-2xl bg-card p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
                <div className="space-y-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Total Overall Attendance
                  </span>
                  <div className="flex items-baseline gap-3">
                    <span className="text-4xl sm:text-5xl font-bold text-foreground/90 tracking-tight">
                      {Math.round(attendanceSummary.overallPercentage)}%
                    </span>
                    {attendanceSummary.belowMinimum ? (
                      <Badge
                        variant="outline"
                        className="bg-destructive/10 text-destructive border-2 border-destructive/40 text-xs font-bold py-1 px-2.5 flex items-center gap-1.5"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Below 75% Requirement</span>
                      </Badge>
                    ) : (
                      <Badge
                        variant="outline"
                        className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-2 border-emerald-500/40 text-xs font-bold py-1 px-2.5 flex items-center gap-1.5"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Above 75% Minimum</span>
                      </Badge>
                    )}
                  </div>
                </div>

                <div className="text-xs font-semibold text-muted-foreground space-y-1">
                  <div>
                    Minimum Mandatory:{' '}
                    <span className="text-foreground font-bold">
                      {attendanceSummary.minimumRequired}%
                    </span>
                  </div>
                  <div>
                    Enrolled Courses:{' '}
                    <span className="text-foreground font-bold">
                      {attendanceSummary.subjects.length} subjects
                    </span>
                  </div>
                </div>
              </div>

              {/* Subject-wise Percentages Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {attendanceSummary.subjects.map((sub) => {
                  const pct = Math.round(sub.percentage);
                  const isBelow = sub.belowMinimum;

                  return (
                    <div
                      key={sub.subjectCode}
                      className="border-2 border-border rounded-2xl p-5 bg-card space-y-3 hover:border-foreground/30 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="font-mono text-xs font-bold text-primary">
                            {sub.subjectCode}
                          </span>
                          <h4 className="text-sm font-semibold text-foreground/90 leading-snug line-clamp-1">
                            {sub.subjectName}
                          </h4>
                        </div>
                        <span
                          className={`text-2xl font-bold tracking-tight ${
                            isBelow
                              ? 'text-destructive'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {pct}%
                        </span>
                      </div>

                      {/* Visual Progress Bar (Border based, no box shadows) */}
                      <div className="w-full h-2 rounded-full bg-muted border border-border overflow-hidden">
                        <div
                          className={`h-full transition-all ${
                            isBelow ? 'bg-destructive' : 'bg-emerald-500'
                          }`}
                          style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                        />
                      </div>

                      <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground pt-0.5">
                        <span>
                          {sub.present} / {sub.totalCounted} Attended
                        </span>
                        {isBelow ? (
                          <span className="text-destructive font-bold text-[11px]">
                            Shortage Alert
                          </span>
                        ) : (
                          <span className="text-emerald-600 dark:text-emerald-400 font-bold text-[11px]">
                            On Track
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="p-8 text-center border-2 border-border rounded-2xl bg-card text-muted-foreground text-xs font-semibold">
              No attendance data recorded yet for the current term.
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
