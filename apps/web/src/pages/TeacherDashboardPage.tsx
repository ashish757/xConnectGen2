import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useGetTeacherLecturesTodayQuery,
  useGetTeacherLecturesPendingQuery,
} from '../api/apiSlice';
import { AttendanceState } from '@xconnect/contracts';
import { TeacherNavbar } from '../components/layout/TeacherNavbar';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import {
  Clock,
  Users,
  MapPin,
  CheckCircle2,
  AlertTriangle,
  Calendar,
  Coffee,
  ArrowRight,
  ExternalLink,
  Edit,
  Loader2,
  CalendarCheck,
  Sparkles,
} from 'lucide-react';

const STANDARD_PERIOD_TIMES: Record<number, { start: string; end: string }> = {
  1: { start: '08:50', end: '09:40' },
  2: { start: '09:40', end: '10:30' },
  3: { start: '10:40', end: '11:30' },
  4: { start: '11:30', end: '12:20' },
  5: { start: '13:10', end: '14:00' },
  6: { start: '14:00', end: '14:50' },
  7: { start: '15:00', end: '15:50' },
  8: { start: '15:50', end: '16:40' },
};

export function TeacherDashboardPage() {
  const navigate = useNavigate();

  const { data: todayLectures, isLoading: isLoadingToday } = useGetTeacherLecturesTodayQuery(
    undefined,
    { refetchOnMountOrArgChange: true },
  );
  const { data: pendingLectures } = useGetTeacherLecturesPendingQuery(
    undefined,
    { refetchOnMountOrArgChange: true },
  );

  const lectures = React.useMemo(() => {
    if (!Array.isArray(todayLectures)) return [];
    return todayLectures
      .filter((l) => l.status !== 'CANCELLED')
      .sort((a, b) => a.periodNumber - b.periodNumber);
  }, [todayLectures]);

  // Current real-time clock
  const [currentTime, setCurrentTime] = React.useState<Date>(new Date());
  React.useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  const formatTime = (isoString?: string | null) => {
    if (!isoString) return '--:--';
    try {
      return new Date(isoString).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return isoString;
    }
  };

  // Find currently active lecture
  const currentLecture = React.useMemo(() => {
    const nowMs = currentTime.getTime();
    return lectures.find((lec) => {
      const s = new Date(lec.startsAt).getTime();
      const e = new Date(lec.endsAt).getTime();
      return nowMs >= s && nowMs <= e;
    });
  }, [lectures, currentTime]);

  // Determine current period number (either from live lecture or from timetable times)
  const currentPeriodNumber = React.useMemo(() => {
    if (currentLecture) return currentLecture.periodNumber;

    // Check if current time falls within any standard period
    const nowHours = currentTime.getHours();
    const nowMinutes = currentTime.getMinutes();
    const currentMins = nowHours * 60 + nowMinutes;

    for (let p = 1; p <= 8; p++) {
      const times = STANDARD_PERIOD_TIMES[p];
      if (times) {
        const [sh, sm] = times.start.split(':').map(Number);
        const [eh, em] = times.end.split(':').map(Number);
        const startMins = sh * 60 + sm;
        const endMins = eh * 60 + em;
        if (currentMins >= startMins && currentMins <= endMins) {
          return p;
        }
      }
    }
    return null;
  }, [currentLecture, currentTime]);

  // Determine immediate next period number
  const nextPeriodNumber = React.useMemo(() => {
    if (currentPeriodNumber !== null) {
      return currentPeriodNumber < 8 ? currentPeriodNumber + 1 : null;
    }
    // If before first lecture
    const nowMs = currentTime.getTime();
    const upcoming = lectures.filter((lec) => new Date(lec.startsAt).getTime() > nowMs);
    if (upcoming.length > 0) {
      return upcoming[0].periodNumber;
    }
    return null;
  }, [currentPeriodNumber, currentTime, lectures]);

  // Lecture scheduled for immediate next period
  const nextPeriodLecture = React.useMemo(() => {
    if (!nextPeriodNumber) return null;
    return lectures.find((lec) => lec.periodNumber === nextPeriodNumber) || null;
  }, [nextPeriodNumber, lectures]);

  // If next period is free, find any subsequent lecture later today
  const subsequentLecture = React.useMemo(() => {
    if (nextPeriodLecture || !nextPeriodNumber) return null;
    return lectures.find((lec) => lec.periodNumber > nextPeriodNumber) || null;
  }, [nextPeriodLecture, nextPeriodNumber, lectures]);

  // Metrics summary
  const daySummary = React.useMemo(() => {
    const total = lectures.length;
    const nowMs = currentTime.getTime();
    let completed = 0;
    let inSession = 0;
    let remaining = 0;

    for (const lec of lectures) {
      const s = new Date(lec.startsAt).getTime();
      const e = new Date(lec.endsAt).getTime();
      if (nowMs > e) {
        completed++;
      } else if (nowMs >= s && nowMs <= e) {
        inSession++;
      } else {
        remaining++;
      }
    }

    return { total, completed, inSession, remaining };
  }, [lectures, currentTime]);

  // Format today's display date
  const displayDateStr = currentTime.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Persistent Navigation */}
      <TeacherNavbar currentTab="dashboard" />

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Welcome Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground flex items-center gap-2">
              <span>Faculty Dashboard</span>
              <span className="hidden sm:inline-flex items-center gap-1 text-xs px-2.5 py-0.5 rounded-full bg-primary/10 text-primary font-medium">
                <Sparkles className="w-3.5 h-3.5" />
                Live Overview
              </span>
            </h1>
            <p className="text-sm text-muted-foreground flex items-center gap-2">
              <Calendar className="w-4 h-4 text-primary" />
              <span>{displayDateStr}</span>
            </p>
          </div>

          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/teacher/timetable')}
              className="gap-2 text-xs font-semibold border-2 border-border"
            >
              <Calendar className="w-3.5 h-3.5 text-primary" />
              <span>Full Timetable</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/teacher/reports')}
              className="gap-2 text-xs font-semibold border-2 border-border"
            >
              <CalendarCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>Attendance Reports</span>
            </Button>
          </div>
        </div>

        {/* Hero Section: Current Class & Next Period Status */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Hero Card: Current Class */}
          <div className="lg:col-span-7 bg-card border-2 border-border rounded-3xl p-6 sm:p-7 relative overflow-hidden flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-primary" />
                  <span>Current Class Status</span>
                </span>

                {currentLecture ? (
                  <Badge className="bg-emerald-500 text-white border-transparent text-xs px-3 py-1 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-white animate-ping" />
                    <span>In Session • Period {currentLecture.periodNumber}</span>
                  </Badge>
                ) : (
                  <Badge variant="secondary" className="text-xs px-3 py-1 bg-muted text-muted-foreground font-medium">
                    No Active Class
                  </Badge>
                )}
              </div>

              {currentLecture ? (
                <div className="space-y-4 pt-1">
                  <div>
                    <h2 className="text-xl sm:text-2xl font-black text-foreground tracking-tight">
                      {currentLecture.subjectCode} — {currentLecture.subjectName}
                    </h2>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Batch {currentLecture.batchCode}
                      {currentLecture.subGroup && ` • Group ${currentLecture.subGroup}`}
                      {currentLecture.sectionCode && ` • Section ${currentLecture.sectionCode}`}
                    </p>
                  </div>

                  {/* Highlights Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2">
                    <div className="p-3 rounded-2xl bg-muted/40 border space-y-1">
                      <span className="text-[11px] font-medium text-muted-foreground flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-primary" />
                        Room
                      </span>
                      <p className="text-sm font-bold text-foreground truncate">
                        {currentLecture.roomLabel || currentLecture.room || 'Room TBA'}
                      </p>
                    </div>

                    <div className="p-3 rounded-2xl bg-muted/40 border space-y-1">
                      <span className="text-[11px] font-medium text-muted-foreground flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-sky-500" />
                        Time
                      </span>
                      <p className="text-sm font-bold text-foreground">
                        {formatTime(currentLecture.startsAt)} - {formatTime(currentLecture.endsAt)}
                      </p>
                    </div>

                    <div className="p-3 rounded-2xl bg-muted/40 border space-y-1 col-span-2 sm:col-span-1">
                      <span className="text-[11px] font-medium text-muted-foreground flex items-center gap-1">
                        <Users className="w-3.5 h-3.5 text-emerald-500" />
                        Attendance
                      </span>
                      <p className="text-sm font-bold text-foreground capitalize">
                        {currentLecture.attendanceState === AttendanceState.MARKED_EDITABLE
                          ? 'Marked'
                          : currentLecture.attendanceState === AttendanceState.LOCKED
                          ? 'Locked'
                          : 'Unmarked'}
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="py-6 space-y-2">
                  <div className="inline-flex p-3 rounded-2xl bg-primary/10 text-primary mb-1">
                    <Coffee className="w-6 h-6" />
                  </div>
                  <h3 className="text-lg sm:text-xl font-bold text-foreground">
                    {currentPeriodNumber
                      ? `Period ${currentPeriodNumber} is currently Free`
                      : 'No class in session right now'}
                  </h3>
                  <p className="text-xs sm:text-sm text-muted-foreground max-w-md">
                    {daySummary.completed >= daySummary.total && daySummary.total > 0
                      ? 'You have completed all scheduled teaching lectures for today! Great job.'
                      : daySummary.remaining > 0
                      ? `You have ${daySummary.remaining} upcoming lecture(s) remaining on your schedule today.`
                      : 'You have no lectures assigned for today. Use this time for course preparation, grading, or office hours.'}
                  </p>
                </div>
              )}
            </div>

            {/* Hero Quick Action */}
            {currentLecture && (
              <div className="pt-2 border-t">
                <Button
                  onClick={() => navigate(`/teacher/attendance/${currentLecture.id}`)}
                  className="w-full sm:w-auto gap-2 text-xs font-semibold"
                >
                  <span>
                    {currentLecture.attendanceState === AttendanceState.MARKED_EDITABLE
                      ? 'Edit Session Attendance'
                      : 'Mark Class Attendance'}
                  </span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </Button>
              </div>
            )}
          </div>

          {/* Right Hero Card: Next Period & Free Period Status */}
          <div className="lg:col-span-5 bg-card border-2 border-border rounded-3xl p-6 sm:p-7 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <ArrowRight className="w-4 h-4 text-primary" />
                  <span>Next Period Status</span>
                </span>
                {nextPeriodNumber && (
                  <Badge variant="outline" className="text-[11px] font-mono">
                    Period {nextPeriodNumber}
                  </Badge>
                )}
              </div>

              {nextPeriodLecture ? (
                /* Next Period is Scheduled */
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-sky-500/10 border border-sky-500/20 space-y-2">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-sky-500" />
                      <span className="text-xs font-bold text-sky-700 dark:text-sky-300 uppercase">
                        Scheduled Lecture
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-foreground">
                      {nextPeriodLecture.subjectCode} — {nextPeriodLecture.subjectName}
                    </h3>
                    <div className="space-y-1 text-xs text-muted-foreground">
                      <p className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5" />
                        <span>
                          {formatTime(nextPeriodLecture.startsAt)} - {formatTime(nextPeriodLecture.endsAt)}
                        </span>
                      </p>
                      <p className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5" />
                        <span>Room: {nextPeriodLecture.roomLabel || nextPeriodLecture.room || 'TBA'}</span>
                      </p>
                      <p className="flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5" />
                        <span>Batch: {nextPeriodLecture.batchCode}</span>
                      </p>
                    </div>
                  </div>
                </div>
              ) : nextPeriodNumber ? (
                /* Next Period is FREE */
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 space-y-2.5">
                    <div className="flex items-center gap-2">
                      <Coffee className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                        Next Period (P{nextPeriodNumber}) is FREE
                      </span>
                    </div>
                    <p className="text-xs text-emerald-900/80 dark:text-emerald-200/80">
                      You have no scheduled teaching lecture in Period {nextPeriodNumber}.
                    </p>
                  </div>

                  {/* Mention subsequent lecture if any */}
                  {subsequentLecture ? (
                    <div className="p-3.5 rounded-2xl bg-muted/40 border space-y-1.5">
                      <span className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-primary" />
                        Subsequent Scheduled Class:
                      </span>
                      <p className="text-xs font-bold text-foreground">
                        Period {subsequentLecture.periodNumber}: {subsequentLecture.subjectCode} — {subsequentLecture.subjectName}
                      </p>
                      <p className="text-[11px] text-muted-foreground flex items-center gap-2">
                        <span>Room {subsequentLecture.roomLabel || subsequentLecture.room || 'TBA'}</span>
                        <span>•</span>
                        <span>Starts at {formatTime(subsequentLecture.startsAt)}</span>
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground italic">
                      No further lectures scheduled for the remainder of today.
                    </p>
                  )}
                </div>
              ) : (
                /* No next period / day ended */
                <div className="py-4 space-y-2">
                  <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="w-5 h-5" />
                    <span className="text-sm font-bold">End of Day's Timetable</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    All scheduled periods for today are complete. Have a restful evening!
                  </p>
                </div>
              )}
            </div>

            {/* Quick Link */}
            <div className="pt-2 border-t flex items-center justify-between text-xs text-muted-foreground">
              <span>View full schedule & week layout</span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => navigate('/teacher/timetable')}
                className="gap-1 text-xs text-primary font-semibold hover:bg-primary/10 p-0 h-auto"
              >
                <span>Timetable</span>
                <ArrowRight className="w-3 h-3" />
              </Button>
            </div>
          </div>
        </div>

        {/* Section 2: Day Brief & Visual Period Tracker (P1 through P8) */}
        <section className="bg-card border-2 border-border rounded-3xl p-6 sm:p-7 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-foreground tracking-tight flex items-center gap-2">
                <span>Today's Periods Overview</span>
                <Badge variant="outline" className="text-xs font-mono font-semibold">
                  {daySummary.completed} of {daySummary.total} Completed
                </Badge>
              </h2>
              <p className="text-xs text-muted-foreground">
                Visual timeline of all 8 timetable slots for today with live indicators.
              </p>
            </div>

            {/* Quick Metrics */}
            <div className="flex items-center gap-2 text-xs flex-wrap">
              <span className="px-2.5 py-1 rounded-xl bg-muted/60 text-muted-foreground font-medium">
                Total: <strong className="text-foreground">{daySummary.total}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-medium">
                Taken: <strong>{daySummary.completed}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-xl bg-primary/10 text-primary font-medium">
                In Session: <strong>{daySummary.inSession}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-xl bg-muted/60 text-muted-foreground font-medium">
                Remaining: <strong className="text-foreground">{daySummary.remaining}</strong>
              </span>
            </div>
          </div>

          {/* Periods Strip (P1 to P8) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((periodNum) => {
              const lec = lectures.find((l) => l.periodNumber === periodNum);
              const defaultTime = STANDARD_PERIOD_TIMES[periodNum];
              const timeDisplay = lec
                ? `${formatTime(lec.startsAt)}`
                : defaultTime?.start || `P${periodNum}`;

              const isLive = currentLecture?.periodNumber === periodNum;
              const isNext = nextPeriodNumber === periodNum;
              const isPast =
                lec && new Date(lec.endsAt).getTime() < currentTime.getTime();

              return (
                <div
                  key={periodNum}
                  className={`rounded-2xl p-3 border flex flex-col justify-between space-y-2 transition-all relative ${
                    isLive
                      ? 'bg-primary/10 border-2 border-primary ring-2 ring-primary/30'
                      : isNext
                      ? 'bg-sky-500/10 border-sky-400 dark:border-sky-700'
                      : isPast
                      ? 'bg-muted/20 border-border/60 opacity-80'
                      : lec
                      ? 'bg-card border-border hover:border-primary/40'
                      : 'bg-muted/10 border-dashed border-border/50 text-muted-foreground'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-xs font-bold text-foreground">
                      P{periodNum}
                    </span>
                    <span className="text-[10px] text-muted-foreground font-mono">
                      {timeDisplay}
                    </span>
                  </div>

                  {lec ? (
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-foreground truncate" title={lec.subjectName}>
                        {lec.subjectCode}
                      </p>
                      <p className="text-[10px] text-muted-foreground truncate">
                        {lec.roomLabel || lec.room || 'Room TBA'}
                      </p>
                      <div className="pt-1">
                        {isLive ? (
                          <Badge className="bg-emerald-500 text-white text-[9px] px-1.5 py-0 font-bold uppercase tracking-wide">
                            Live Now
                          </Badge>
                        ) : isNext ? (
                          <Badge variant="outline" className="text-sky-600 dark:text-sky-400 border-sky-300 text-[9px] px-1.5 py-0 font-semibold">
                            Next
                          </Badge>
                        ) : isPast ? (
                          <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-0.5">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Taken</span>
                          </span>
                        ) : (
                          <span className="text-[10px] text-muted-foreground font-medium">
                            Upcoming
                          </span>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="py-2 space-y-1">
                      <p className="text-xs font-semibold text-muted-foreground/70">
                        Free
                      </p>
                      <div className="pt-1">
                        {isLive ? (
                          <Badge variant="outline" className="text-[9px] px-1.5 py-0 border-primary text-primary">
                            Current
                          </Badge>
                        ) : isNext ? (
                          <Badge variant="outline" className="text-[9px] px-1.5 py-0 border-sky-400 text-sky-600 dark:text-sky-400">
                            Next
                          </Badge>
                        ) : null}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Pending Unmarked Backdated Alert (if any) */}
        {Array.isArray(pendingLectures) && pendingLectures.length > 0 && (
          <div className="border-2 border-amber-300 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/20 rounded-3xl p-5 space-y-3">
            <div className="flex items-start sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-amber-500/20 text-amber-700 dark:text-amber-300">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-amber-900 dark:text-amber-200">
                    {pendingLectures.length} Past {pendingLectures.length === 1 ? 'Lecture Requires' : 'Lectures Require'} Attendance Marking
                  </h3>
                  <p className="text-xs text-amber-800/80 dark:text-amber-300/80">
                    Faculty must submit attendance within the institutional window before records lock automatically.
                  </p>
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate('/teacher/reports?tab=UNMARKED')}
                className="text-xs font-semibold shrink-0 border-2 border-amber-300 bg-white/60 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200"
              >
                View All Unmarked
              </Button>
            </div>
          </div>
        )}

        {/* Section 3: Today's Classes & Attendance Marking (Below the line) */}
        <section className="bg-card border-2 border-border rounded-3xl p-6 sm:p-7 space-y-6">
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-foreground tracking-tight flex items-center gap-2">
                <CalendarCheck className="w-5 h-5 text-primary" />
                <span>Today's Classes & Attendance</span>
              </h2>
              <p className="text-xs text-muted-foreground">
                Mark attendance or review rosters for your scheduled classes today.
              </p>
            </div>
          </div>

          {isLoadingToday ? (
            <div className="flex flex-col items-center justify-center py-12 text-muted-foreground gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
              <p className="text-xs">Loading today's classes...</p>
            </div>
          ) : lectures.length === 0 ? (
            <div className="text-center py-12 border-2 border-dashed border-border rounded-2xl p-6 space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-muted/60 flex items-center justify-center text-muted-foreground mx-auto">
                <Calendar className="w-6 h-6" />
              </div>
              <h3 className="text-base font-semibold text-foreground">
                No classes scheduled for today
              </h3>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                Enjoy your teaching-free day or check your weekly timetable for upcoming scheduled sessions.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate('/teacher/timetable')}
                className="mt-2 text-xs font-semibold border-2 border-border"
              >
                <span>Open Timetable</span>
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {lectures.map((lec) => {
                const isMarked =
                  lec.attendanceState === AttendanceState.MARKED_EDITABLE;
                const isLocked = lec.attendanceState === AttendanceState.LOCKED;

                const isCurrent = currentLecture?.id === lec.id;

                return (
                  <div
                    key={lec.id}
                    className={`rounded-2xl border-2 p-5 flex flex-col justify-between space-y-4 transition-all ${
                      isCurrent
                        ? 'bg-primary/5 border-primary ring-2 ring-primary/20'
                        : 'bg-card border-border hover:border-border/90'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="outline" className="font-mono text-xs font-bold">
                          Period {lec.periodNumber}
                        </Badge>

                        {isLocked ? (
                          <Badge variant="secondary" className="bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 text-[10px]">
                            Locked
                          </Badge>
                        ) : isMarked ? (
                          <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 text-[10px] font-semibold">
                            Marked
                          </Badge>
                        ) : (
                          <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30 text-[10px] font-semibold">
                            Unmarked
                          </Badge>
                        )}
                      </div>

                      <div>
                        <h4 className="text-base font-bold text-foreground">
                          {lec.subjectCode}
                        </h4>
                        <p className="text-xs text-muted-foreground line-clamp-1">
                          {lec.subjectName}
                        </p>
                      </div>

                      <div className="space-y-1.5 text-xs text-muted-foreground pt-1 border-t border-border/50">
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-muted-foreground/70" />
                            <span>{formatTime(lec.startsAt)} - {formatTime(lec.endsAt)}</span>
                          </span>
                          <span className="flex items-center gap-1 font-medium text-foreground">
                            <MapPin className="w-3.5 h-3.5 text-muted-foreground/70" />
                            <span>{lec.roomLabel || lec.room || 'Room TBA'}</span>
                          </span>
                        </div>
                        <div className="flex items-center gap-1 text-muted-foreground">
                          <Users className="w-3.5 h-3.5 text-muted-foreground/70" />
                          <span>Batch: {lec.batchCode}</span>
                          {lec.subGroup && <span>({lec.subGroup})</span>}
                        </div>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-border/50">
                      {isLocked ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => navigate(`/teacher/attendance/${lec.id}`)}
                          className="w-full text-xs font-semibold gap-1.5 border-2 border-border"
                        >
                          <span>View Records</span>
                          <ExternalLink className="w-3 h-3" />
                        </Button>
                      ) : isMarked ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => navigate(`/teacher/attendance/${lec.id}`)}
                          className="w-full text-xs font-semibold gap-1.5 border-2 border-emerald-400 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10"
                        >
                          <Edit className="w-3 h-3" />
                          <span>Edit Attendance</span>
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          onClick={() => navigate(`/teacher/attendance/${lec.id}`)}
                          className="w-full text-xs font-semibold gap-1.5 bg-primary text-primary-foreground border border-primary/40"
                        >
                          <span>Mark Attendance</span>
                          <ExternalLink className="w-3 h-3" />
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
