import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useListStudentQuizzesQuery,
  useStartStudentQuizMutation,
  useGetStudentAttendanceSummaryQuery,
} from '../api/apiSlice';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { Alert, AlertDescription } from '../components/ui/alert';
import { StudentQuizTakingModal } from '../components/quiz/StudentQuizTakingModal';
import { StudentScorecardModal } from '../components/quiz/StudentScorecardModal';
import { StudentNavbar } from '../components/layout/StudentNavbar';
import { BunkCalculator } from '../components/attendance/BunkCalculator';
import {
  BookOpen,
  Calendar,
  Clock,
  Play,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Award,
  Sparkles,
  Search,
  ShieldAlert,
  CalendarCheck,
  ChevronRight,
  Radio,
} from 'lucide-react';
import type { StudentQuizSummary } from '@xconnect/contracts';

export function StudentDashboardPage() {
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = React.useState<'ACTIVE' | 'COMPLETED'>(
    'ACTIVE',
  );
  const [searchQuery, setSearchQuery] = React.useState('');
  const [takingQuizId, setTakingQuizId] = React.useState<string | null>(null);
  const [selectedScorecardQuizId, setSelectedScorecardQuizId] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [attendanceBlockedNotice, setAttendanceBlockedNotice] = React.useState<{
    quizTitle: string;
    message: string;
  } | null>(null);

  const { data: quizzes, isLoading } = useListStudentQuizzesQuery(undefined, {
    pollingInterval: 15000, // Poll every 15s to update countdowns/live status
  });

  const { data: attendanceSummary } = useGetStudentAttendanceSummaryQuery();

  const [startQuiz, { isLoading: isStarting }] = useStartStudentQuizMutation();

  const handleStartOrResume = async (quiz: StudentQuizSummary) => {
    setActionError(null);
    setAttendanceBlockedNotice(null);
    try {
      await startQuiz(quiz.id).unwrap();
      setTakingQuizId(quiz.id);
    } catch (err: any) {
      const isBlocked =
        err?.data?.code === 'ATTENDANCE_BLOCKED' ||
        err?.code === 'ATTENDANCE_BLOCKED' ||
        err?.data?.message?.toLowerCase().includes('absent') ||
        err?.message?.toLowerCase().includes('absent');

      const msg =
        err?.data?.message || err?.message || 'Failed to start quiz session.';

      if (isBlocked) {
        setAttendanceBlockedNotice({
          quizTitle: quiz.title,
          message: msg,
        });
      }
      setActionError(msg);
    }
  };

  const allQuizzes = quizzes || [];

  const activeQuizzes = allQuizzes.filter(
    (q) => q.derivedState === 'LIVE' || q.derivedState === 'SCHEDULED',
  );
  const completedQuizzes = allQuizzes.filter(
    (q) => q.derivedState === 'CLOSED' || q.attemptStatus === 'SUBMITTED',
  );

  const displayedQuizzes = (
    activeTab === 'ACTIVE' ? activeQuizzes : completedQuizzes
  ).filter((q) => {
    if (!searchQuery.trim()) return true;
    return q.title.toLowerCase().includes(searchQuery.toLowerCase());
  });

  // Urgent quiz calculations (Live test or starting within 1 hour per DECISIONS.md)
  const urgentLiveQuiz = React.useMemo(() => {
    return allQuizzes.find(
      (q) => q.derivedState === 'LIVE' && q.attemptStatus !== 'SUBMITTED'
    );
  }, [allQuizzes]);

  const urgentStartingSoonQuiz = React.useMemo(() => {
    if (urgentLiveQuiz) return null;
    const now = Date.now();
    return allQuizzes.find((q) => {
      if (q.derivedState !== 'SCHEDULED' || q.attemptStatus === 'SUBMITTED') return false;
      const startMs = new Date(q.startsAt).getTime();
      const diffMs = startMs - now;
      return diffMs > 0 && diffMs <= 3600000; // starting within 1 hour
    });
  }, [allQuizzes, urgentLiveQuiz]);

  const stats = React.useMemo(() => {
    let liveCount = 0;
    let upcomingCount = 0;
    let completedCount = 0;
    let totalScore = 0;
    let scoredCount = 0;

    for (const q of allQuizzes) {
      if (q.derivedState === 'LIVE' && q.attemptStatus !== 'SUBMITTED') {
        liveCount++;
      } else if (q.derivedState === 'SCHEDULED') {
        upcomingCount++;
      }
      if (q.attemptStatus === 'SUBMITTED') {
        completedCount++;
        if (typeof q.score === 'number' && typeof q.totalQuestions === 'number' && q.totalQuestions > 0) {
          totalScore += (q.score / q.totalQuestions) * 100;
          scoredCount++;
        }
      }
    }

    const avgScore = scoredCount > 0 ? Math.round(totalScore / scoredCount) : null;
    return { liveCount, upcomingCount, completedCount, avgScore };
  }, [allQuizzes]);

  const formatDateTime = (isoString: string) => {
    try {
      const d = new Date(isoString);
      return d.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return isoString;
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Header */}
      <StudentNavbar currentTab="quizzes" />

      {/* Main Body */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Urgent Live Quiz Banner (Per PRD & DECISIONS.md: live test or starting within 1 hour) */}
        {urgentLiveQuiz && (
          <div
            role="region"
            aria-label="Urgent live quiz banner"
            className="p-5 sm:p-6 bg-gradient-to-r from-red-600/20 via-primary/15 to-transparent border-2 border-red-500/50 rounded-3xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xl"
          >
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-red-600 text-white flex items-center justify-center shrink-0 shadow-lg">
                <Radio className="w-5 h-5 animate-pulse" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Badge variant="destructive" className="text-[10px] uppercase font-bold tracking-wider">
                    Live Assessment Active
                  </Badge>
                  <span className="text-xs text-muted-foreground font-mono">
                    {urgentLiveQuiz.durationMinutes}m window
                  </span>
                </div>
                <h2 className="text-lg font-black text-foreground tracking-tight">
                  {urgentLiveQuiz.title}
                </h2>
                <p className="text-xs text-muted-foreground">
                  Continuous evaluation quiz is currently live. Complete your answers before the time window expires.
                </p>
              </div>
            </div>

            <Button
              onClick={() => handleStartOrResume(urgentLiveQuiz)}
              className="bg-red-600 hover:bg-red-700 text-white font-bold text-xs gap-1.5 shadow-md w-full sm:w-auto shrink-0 py-2.5 px-4"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Take Test Now</span>
            </Button>
          </div>
        )}

        {/* Upcoming Quiz Starting Within 1 Hour */}
        {urgentStartingSoonQuiz && (
          <div
            role="region"
            aria-label="Upcoming quiz starting soon banner"
            className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-2xl flex items-center justify-between gap-3 shadow-sm"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 font-bold">
                <Clock className="w-4 h-4" />
              </div>
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-amber-700 dark:text-amber-400">
                    Assessment Starting Soon (Within 1 Hour)
                  </span>
                  <Badge variant="outline" className="text-[10px] text-amber-600 border-amber-500/30">
                    Upcoming
                  </Badge>
                </div>
                <div className="text-xs font-bold text-foreground">
                  {urgentStartingSoonQuiz.title}
                </div>
              </div>
            </div>

            <div className="text-[11px] font-mono text-muted-foreground hidden sm:block">
              Starts: {formatDateTime(urgentStartingSoonQuiz.startsAt)}
            </div>
          </div>
        )}

        {/* Welcome Banner */}
        <div className="bg-gradient-to-r from-primary/15 via-primary/5 to-transparent p-6 sm:p-8 rounded-3xl border space-y-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary px-3 py-1 rounded-full bg-primary/10">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Welcome to your academic assessments</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            Assessments Dashboard
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground max-w-2xl">
            View live scheduled tests, take real-time assessments, and review your continuous evaluation performance scores.
          </p>
        </div>

        {/* Attendance Blocked Banner (ATTENDANCE_BLOCKED) */}
        {attendanceBlockedNotice && (
          <div
            role="alert"
            aria-label="Attendance blocked notice"
            className="p-4 sm:p-5 bg-destructive/10 border-2 border-destructive/30 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 animate-in fade-in"
          >
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-destructive/20 text-destructive flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm font-bold text-destructive">
                    Attendance Gate: Quiz Attempt Refused
                  </h3>
                  <Badge variant="destructive" className="text-[10px] uppercase font-mono tracking-wide">
                    ATTENDANCE_BLOCKED
                  </Badge>
                </div>
                <p className="text-xs text-foreground font-medium">
                  {attendanceBlockedNotice.message}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Continuous evaluation quizzes require attendance in the associated lecture. If you believe this attendance record is in error, please contact your instructor.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
              <Button
                variant="default"
                size="sm"
                onClick={() => navigate('/student/attendance')}
                className="text-xs w-full sm:w-auto"
              >
                View Attendance
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setAttendanceBlockedNotice(null)}
                className="text-xs"
              >
                Dismiss
              </Button>
            </div>
          </div>
        )}

        {/* Global Action Error Alert (when not already shown as blocked banner) */}
        {actionError && !attendanceBlockedNotice && (
          <Alert variant="destructive" className="py-2.5">
            <AlertCircle className="w-4 h-4" />
            <AlertDescription className="text-xs font-medium">
              {actionError}
            </AlertDescription>
          </Alert>
        )}

        {/* Quick Portal Navigation Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div
            onClick={() => navigate('/student/attendance')}
            className="p-4 rounded-2xl bg-card border hover:border-primary/50 cursor-pointer transition-all hover:shadow-md flex items-center justify-between group"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold">
                <CalendarCheck className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-bold text-foreground group-hover:text-primary transition-colors">
                  Attendance Tracker & Bunk Calculator
                </div>
                <div className="text-[11px] text-muted-foreground">
                  Check overall percentage, policy threshold warnings & records
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:translate-x-0.5 transition-transform" />
          </div>

          <div
            onClick={() => navigate('/student/timetable')}
            className="p-4 rounded-2xl bg-card border hover:border-primary/50 cursor-pointer transition-all hover:shadow-md flex items-center justify-between group"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center font-bold">
                <Calendar className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-bold text-foreground group-hover:text-primary transition-colors">
                  Weekly Timetable
                </div>
                <div className="text-[11px] text-muted-foreground">
                  View scheduled periods, instructor details & holiday notices
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:translate-x-0.5 transition-transform" />
          </div>
        </div>

        {/* Primary Attendance Hub (Per DECISIONS.md: Attendance is the primary landing view) */}
        {attendanceSummary && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                <CalendarCheck className="w-4 h-4 text-emerald-600" />
                <span>Attendance Standing & Statistics</span>
              </h2>
              <button
                onClick={() => navigate('/student/attendance')}
                className="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
              >
                <span>Full Attendance Records</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <BunkCalculator
              overallPresent={
                attendanceSummary.subjects?.reduce((sum, s) => sum + s.present, 0) ?? 0
              }
              overallTotal={
                attendanceSummary.subjects?.reduce((sum, s) => sum + s.totalCounted, 0) ?? 0
              }
              policyMinimum={attendanceSummary.minimumRequired ?? 75}
              subjects={attendanceSummary.subjects}
            />
          </div>
        )}

        {/* Stats Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="bg-card border rounded-2xl p-4 space-y-1 shadow-sm">
            <div className="flex items-center justify-between text-muted-foreground text-xs font-medium">
              <span>Live Tests</span>
              {stats.liveCount > 0 && (
                <span className="flex h-2 w-2 relative">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                </span>
              )}
            </div>
            <div className="text-2xl font-bold text-foreground">
              {stats.liveCount}
            </div>
            <div className="text-[11px] text-muted-foreground">Ready to take now</div>
          </div>

          <div className="bg-card border rounded-2xl p-4 space-y-1 shadow-sm">
            <div className="text-muted-foreground text-xs font-medium flex items-center justify-between">
              <span>Upcoming</span>
              <Calendar className="w-3.5 h-3.5 text-sky-500" />
            </div>
            <div className="text-2xl font-bold text-foreground">
              {stats.upcomingCount}
            </div>
            <div className="text-[11px] text-muted-foreground">Scheduled for batch</div>
          </div>

          <div className="bg-card border rounded-2xl p-4 space-y-1 shadow-sm">
            <div className="text-muted-foreground text-xs font-medium flex items-center justify-between">
              <span>Completed</span>
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
            </div>
            <div className="text-2xl font-bold text-foreground">
              {stats.completedCount}
            </div>
            <div className="text-[11px] text-muted-foreground">Submitted tests</div>
          </div>

          <div className="bg-card border rounded-2xl p-4 space-y-1 shadow-sm">
            <div className="text-muted-foreground text-xs font-medium flex items-center justify-between">
              <span>Average Score</span>
              <Award className="w-3.5 h-3.5 text-amber-500" />
            </div>
            <div className="text-2xl font-bold text-foreground">
              {stats.avgScore !== null ? `${stats.avgScore}%` : '—'}
            </div>
            <div className="text-[11px] text-muted-foreground">Graded performance</div>
          </div>
        </div>

        {/* Tabs & Search */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
          <div className="flex items-center gap-1.5 p-1 bg-muted/50 rounded-xl border text-xs font-medium">
            <button
              onClick={() => setActiveTab('ACTIVE')}
              className={`px-4 py-1.5 rounded-lg transition-colors ${
                activeTab === 'ACTIVE'
                  ? 'bg-card text-foreground shadow-sm font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Live & Upcoming ({activeQuizzes.length})
            </button>
            <button
              onClick={() => setActiveTab('COMPLETED')}
              className={`px-4 py-1.5 rounded-lg transition-colors ${
                activeTab === 'COMPLETED'
                  ? 'bg-card text-foreground shadow-sm font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Past & Completed ({completedQuizzes.length})
            </button>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              placeholder="Search quizzes..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-md border border-input bg-background pl-9 pr-3 py-1.5 text-xs shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>
        </div>

        {/* Quizzes List */}
        {isLoading ? (
          <div className="flex items-center justify-center py-20 text-muted-foreground gap-3">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
            <span className="text-sm">Loading your quizzes...</span>
          </div>
        ) : displayedQuizzes.length === 0 ? (
          <div className="py-20 text-center rounded-3xl border border-dashed bg-card/30 p-8 space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-muted flex items-center justify-center text-muted-foreground mx-auto">
              <BookOpen className="w-6 h-6" />
            </div>
            <h3 className="text-base font-semibold text-foreground">
              {activeTab === 'ACTIVE'
                ? 'No active or upcoming quizzes'
                : 'No past quizzes yet'}
            </h3>
            <p className="text-xs text-muted-foreground max-w-sm mx-auto">
              {activeTab === 'ACTIVE'
                ? 'When your faculty schedules a quiz for your batch, it will appear here.'
                : 'Completed test results and auto-graded scores will appear here after submission.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {displayedQuizzes.map((quiz) => {
              const isLive = quiz.derivedState === 'LIVE';
              const isScheduled = quiz.derivedState === 'SCHEDULED';
              const isSubmitted = quiz.attemptStatus === 'SUBMITTED';
              const isInProgress = quiz.attemptStatus === 'IN_PROGRESS';

              return (
                <div
                  key={quiz.id}
                  className="bg-card border rounded-3xl p-6 flex flex-col justify-between space-y-5 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {isLive && !isSubmitted && (
                          <Badge
                            variant="secondary"
                            className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 text-xs flex items-center gap-1 font-semibold"
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            Live Now
                          </Badge>
                        )}
                        {isScheduled && (
                          <Badge
                            variant="secondary"
                            className="bg-sky-500/15 text-sky-700 dark:text-sky-400 border-sky-500/30 text-xs"
                          >
                            Upcoming
                          </Badge>
                        )}
                        {isSubmitted && (
                          <Badge
                            variant="secondary"
                            className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 text-xs flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            Submitted
                          </Badge>
                        )}

                        <Badge
                          variant="outline"
                          className="text-[10px] font-mono text-muted-foreground"
                        >
                          {quiz.batchCode}
                        </Badge>
                      </div>

                      <div className="text-xs font-mono text-muted-foreground flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        {quiz.durationMinutes}m
                      </div>
                    </div>

                    <h3 className="text-lg font-bold text-foreground tracking-tight line-clamp-2">
                      {quiz.title}
                    </h3>

                    <div className="space-y-1.5 text-xs text-muted-foreground">
                      <div className="flex items-center gap-2">
                        <Calendar className="w-3.5 h-3.5" />
                        <span>Scheduled: {formatDateTime(quiz.startsAt)}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>{quiz.questionCount} Questions</span>
                      </div>
                    </div>
                  </div>

                  {/* Footer Action / Score */}
                  <div className="pt-3 border-t flex items-center justify-between gap-3">
                    {isSubmitted ? (
                      <div className="flex items-center justify-between w-full">
                        <div>
                          <div className="text-xs text-muted-foreground">
                            Score achieved:
                          </div>
                          <div className="text-sm font-bold text-foreground">
                            {quiz.score ?? 0} / {quiz.totalQuestions ?? quiz.questionCount}
                          </div>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setSelectedScorecardQuizId(quiz.id)}
                          className="gap-1.5 text-xs text-primary border-primary/30 hover:bg-primary/10"
                        >
                          <Award className="w-3.5 h-3.5" />
                          <span>Scorecard</span>
                        </Button>
                      </div>
                    ) : isLive ? (
                      <Button
                        onClick={() => handleStartOrResume(quiz)}
                        disabled={isStarting}
                        className={`w-full gap-2 font-semibold text-xs shadow-md ${
                          isInProgress
                            ? 'bg-amber-600 hover:bg-amber-700 text-white'
                            : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        }`}
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>{isInProgress ? 'Resume Test' : 'Start Test Now'}</span>
                      </Button>
                    ) : (
                      <div className="text-xs text-muted-foreground italic w-full text-center py-1">
                        Available when live
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Taking Modal */}
      {takingQuizId && (
        <StudentQuizTakingModal
          isOpen={Boolean(takingQuizId)}
          onClose={() => setTakingQuizId(null)}
          quizId={takingQuizId}
        />
      )}

      {/* Scorecard Modal */}
      {selectedScorecardQuizId && (
        <StudentScorecardModal
          isOpen={Boolean(selectedScorecardQuizId)}
          onClose={() => setSelectedScorecardQuizId(null)}
          quizId={selectedScorecardQuizId}
        />
      )}
    </div>
  );
}
