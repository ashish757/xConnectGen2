import * as React from 'react';
import {
  useListStudentQuizzesQuery,
  useStartStudentQuizMutation,
} from '../api/apiSlice';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { Alert, AlertDescription } from '../components/ui/alert';
import { StudentQuizTakingModal } from '../components/quiz/StudentQuizTakingModal';
import { StudentScorecardModal } from '../components/quiz/StudentScorecardModal';
import { StudentNavbar } from '../components/layout/StudentNavbar';
import {
  BookOpen,
  Calendar,
  Clock,
  Play,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Award,
  Search,
  ShieldAlert,
  Radio,
  FileQuestion,
  RefreshCw,
} from 'lucide-react';
import type { StudentQuizSummary } from '@xconnect/contracts';

export function StudentQuizzesPage() {
  const [activeTab, setActiveTab] = React.useState<'ACTIVE' | 'COMPLETED'>(
    'ACTIVE',
  );
  const [searchQuery, setSearchQuery] = React.useState('');
  const [takingQuizId, setTakingQuizId] = React.useState<string | null>(null);
  const [selectedScorecardQuizId, setSelectedScorecardQuizId] =
    React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [attendanceBlockedNotice, setAttendanceBlockedNotice] =
    React.useState<{
      quizTitle: string;
      message: string;
    } | null>(null);

  const {
    data: quizzes,
    isLoading,
    refetch,
    isFetching,
  } = useListStudentQuizzesQuery(undefined, {
    pollingInterval: 15000,
  });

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
    const query = searchQuery.toLowerCase();
    return (
      q.title.toLowerCase().includes(query) ||
      (q.subjectCode && q.subjectCode.toLowerCase().includes(query)) ||
      (q.subjectName && q.subjectName.toLowerCase().includes(query))
    );
  });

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
        if (
          typeof q.score === 'number' &&
          typeof q.totalQuestions === 'number' &&
          q.totalQuestions > 0
        ) {
          totalScore += (q.score / q.totalQuestions) * 100;
          scoredCount++;
        }
      }
    }

    const avgScore = scoredCount > 0 ? Math.round(totalScore / scoredCount) : null;
    return { liveCount, upcomingCount, completedCount, avgScore };
  }, [allQuizzes]);

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <StudentNavbar currentTab="quizzes" />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 pb-24 md:pb-8">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-foreground/90 tracking-tight flex items-center gap-2.5">
              <FileQuestion className="w-7 h-7 text-primary" />
              <span>Academic Quizzes</span>
            </h1>
            <p className="text-sm font-medium text-muted-foreground mt-1">
              Continuous assessment tests, instant evaluations, and academic scorecards
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <Button
              variant="outline"
              size="sm"
              onClick={() => refetch()}
              disabled={isFetching}
              className="gap-2 border-2 border-border font-bold text-xs cursor-pointer hover:bg-muted"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </Button>
          </div>
        </div>

        {/* Global Errors / Attendance Blocked Notice */}
        {attendanceBlockedNotice && (
          <Alert variant="destructive" className="border-2 border-destructive bg-destructive/10">
            <ShieldAlert className="w-5 h-5" />
            <div className="space-y-1 ml-2">
              <div className="font-bold text-sm">
                Attendance Blocked: {attendanceBlockedNotice.quizTitle}
              </div>
              <AlertDescription className="text-xs">
                {attendanceBlockedNotice.message}
              </AlertDescription>
            </div>
          </Alert>
        )}

        {actionError && !attendanceBlockedNotice && (
          <Alert variant="destructive" className="border-2 border-destructive bg-destructive/10">
            <AlertCircle className="w-5 h-5" />
            <AlertDescription className="text-xs font-semibold ml-2">
              {actionError}
            </AlertDescription>
          </Alert>
        )}

        {/* Metrics Overview Bar */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-5 rounded-2xl border-2 border-border bg-card space-y-1">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5 text-rose-500 animate-pulse" />
              Live Right Now
            </span>
            <div className="text-3xl font-bold text-foreground/90">{stats.liveCount}</div>
          </div>

          <div className="p-5 rounded-2xl border-2 border-border bg-card space-y-1">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-500" />
              Scheduled Upcoming
            </span>
            <div className="text-3xl font-bold text-foreground/90">{stats.upcomingCount}</div>
          </div>

          <div className="p-5 rounded-2xl border-2 border-border bg-card space-y-1">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
              Completed Tests
            </span>
            <div className="text-3xl font-bold text-foreground/90">{stats.completedCount}</div>
          </div>

          <div className="p-5 rounded-2xl border-2 border-border bg-card space-y-1">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Award className="w-3.5 h-3.5 text-primary" />
              Average Score
            </span>
            <div className="text-3xl font-bold text-foreground/90">
              {stats.avgScore !== null ? `${stats.avgScore}%` : 'N/A'}
            </div>
          </div>
        </div>

        {/* Tab Controls & Search */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 border-b-2 border-border pb-4">
          <div className="flex items-center gap-2 p-1 rounded-2xl bg-muted/60 border-2 border-border w-fit">
            <button
              onClick={() => setActiveTab('ACTIVE')}
              className={`px-4 py-2 rounded-xl text-sm font-bold transition-all cursor-pointer ${
                activeTab === 'ACTIVE'
                  ? 'bg-primary text-primary-foreground border border-primary'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Active &amp; Scheduled ({activeQuizzes.length})
            </button>
            <button
              onClick={() => setActiveTab('COMPLETED')}
              className={`px-4 py-2 rounded-xl text-sm font-bold transition-all cursor-pointer ${
                activeTab === 'COMPLETED'
                  ? 'bg-primary text-primary-foreground border border-primary'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Completed &amp; Evaluated ({completedQuizzes.length})
            </button>
          </div>

          <div className="relative flex-1 sm:max-w-xs">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by title or subject..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 rounded-xl border-2 border-border bg-card text-sm font-medium focus:outline-none focus:border-primary transition-colors"
            />
          </div>
        </div>

        {/* Quizzes List */}
        {isLoading ? (
          <div className="p-16 text-center text-muted-foreground flex flex-col items-center gap-3 border-2 border-border rounded-2xl bg-card">
            <Loader2 className="w-7 h-7 animate-spin text-primary" />
            <span className="text-base font-bold">Loading quizzes...</span>
          </div>
        ) : displayedQuizzes.length === 0 ? (
          <div className="p-16 text-center border-2 border-border rounded-2xl bg-card space-y-2">
            <FileQuestion className="w-10 h-10 text-muted-foreground/50 mx-auto" />
            <h3 className="text-lg font-bold text-foreground">
              {searchQuery ? 'No matching quizzes found' : 'No quizzes in this section'}
            </h3>
            <p className="text-xs text-muted-foreground max-w-sm mx-auto">
              {activeTab === 'ACTIVE'
                ? 'There are currently no active or scheduled quizzes assigned to your batch.'
                : 'You have not completed any quizzes yet.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {displayedQuizzes.map((quiz) => {
              const isLive = quiz.derivedState === 'LIVE';
              const isScheduled = quiz.derivedState === 'SCHEDULED';
              const isSubmitted = quiz.attemptStatus === 'SUBMITTED';
              const hasScore = typeof quiz.score === 'number';

              return (
                <div
                  key={quiz.id}
                  className={`border-2 rounded-2xl bg-card p-6 flex flex-col justify-between space-y-5 transition-all ${
                    isLive && !isSubmitted
                      ? 'border-rose-500/80 bg-rose-500/[0.03]'
                      : 'border-border hover:border-foreground/30'
                  }`}
                >
                  <div className="space-y-3.5">
                    {/* Header Row: Subject & Status */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono font-bold text-muted-foreground flex items-center gap-1.5">
                        <BookOpen className="w-3.5 h-3.5 text-primary" />
                        <span>{quiz.subjectCode || 'General'}</span>
                      </span>

                      {isLive && !isSubmitted && (
                        <Badge className="bg-rose-600 text-white border-transparent text-xs font-bold px-2.5 py-0.5 animate-pulse flex items-center gap-1">
                          <span className="w-2 h-2 rounded-full bg-white" />
                          <span>LIVE</span>
                        </Badge>
                      )}

                      {isScheduled && !isSubmitted && (
                        <Badge
                          variant="outline"
                          className="bg-amber-500/10 text-amber-600 dark:text-amber-400 border-2 border-amber-500/40 text-xs font-bold"
                        >
                          Upcoming
                        </Badge>
                      )}

                      {isSubmitted && (
                        <Badge
                          variant="outline"
                          className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-2 border-emerald-500/40 text-xs font-bold flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Submitted</span>
                        </Badge>
                      )}
                    </div>

                    {/* Title */}
                    <div>
                      <h3 className="text-lg font-bold text-foreground leading-snug">
                        {quiz.title}
                      </h3>
                      {quiz.subjectName && (
                        <p className="text-xs text-muted-foreground font-medium mt-0.5">
                          {quiz.subjectName}
                        </p>
                      )}
                    </div>

                    {/* Meta info pills */}
                    <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                      <div className="flex items-center gap-1.5 text-muted-foreground">
                        <Calendar className="w-3.5 h-3.5 text-primary shrink-0" />
                        <span className="truncate">
                          {new Date(quiz.startsAt).toLocaleDateString([], {
                            month: 'short',
                            day: 'numeric',
                          })}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 text-muted-foreground">
                        <Clock className="w-3.5 h-3.5 text-primary shrink-0" />
                        <span>{quiz.durationMinutes} mins</span>
                      </div>

                      <div className="flex items-center gap-1.5 text-muted-foreground">
                        <FileQuestion className="w-3.5 h-3.5 text-primary shrink-0" />
                        <span>{quiz.questionCount ?? 0} Questions</span>
                      </div>

                      {hasScore && (
                        <div className="flex items-center gap-1.5 text-foreground font-bold">
                          <Award className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          <span>
                            {quiz.score} / {quiz.totalQuestions ?? quiz.questionCount}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Action Button */}
                  <div className="pt-2 border-t-2 border-border/80">
                    {isLive && !isSubmitted ? (
                      <Button
                        size="sm"
                        onClick={() => handleStartOrResume(quiz)}
                        disabled={isStarting}
                        className="w-full bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs gap-2 cursor-pointer py-5"
                      >
                        <Play className="w-4 h-4 fill-white" />
                        <span>{quiz.attemptStatus === 'IN_PROGRESS' ? 'Resume Test' : 'Start Test Now'}</span>
                      </Button>
                    ) : isSubmitted ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setSelectedScorecardQuizId(quiz.id)}
                        className="w-full border-2 border-border font-bold text-xs gap-1.5 cursor-pointer hover:bg-muted py-5"
                      >
                        <Award className="w-4 h-4 text-primary" />
                        <span>View Scorecard</span>
                      </Button>
                    ) : isScheduled ? (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled
                        className="w-full border-2 border-border font-semibold text-xs text-muted-foreground py-5"
                      >
                        <Clock className="w-3.5 h-3.5 mr-1" />
                        <span>
                          Opens at{' '}
                          {new Date(quiz.startsAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled
                        className="w-full border-2 border-border text-xs text-muted-foreground py-5"
                      >
                        Closed
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Quiz Taking Modal */}
        {takingQuizId && (
          <StudentQuizTakingModal
            isOpen={!!takingQuizId}
            quizId={takingQuizId}
            onClose={() => setTakingQuizId(null)}
          />
        )}

        {/* Scorecard Modal */}
        {selectedScorecardQuizId && (
          <StudentScorecardModal
            isOpen={!!selectedScorecardQuizId}
            quizId={selectedScorecardQuizId}
            onClose={() => setSelectedScorecardQuizId(null)}
          />
        )}
      </main>
    </div>
  );
}
