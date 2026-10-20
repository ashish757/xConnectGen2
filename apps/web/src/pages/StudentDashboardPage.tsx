import * as React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import type { RootState, AppDispatch } from '../store/store';
import { performLogout } from '../api/sessionManager';
import {
  useListStudentQuizzesQuery,
  useStartStudentQuizMutation,
} from '../api/apiSlice';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { Alert, AlertDescription } from '../components/ui/alert';
import { StudentQuizTakingModal } from '../components/quiz/StudentQuizTakingModal';
import { StudentScorecardModal } from '../components/quiz/StudentScorecardModal';
import {
  BookOpen,
  Calendar,
  Clock,
  Play,
  CheckCircle2,
  AlertCircle,
  Loader2,
  GraduationCap,
  LogOut,
  Award,
  Sparkles,
  Search,
} from 'lucide-react';
import type { StudentQuizSummary } from '@xconnect/contracts';

export function StudentDashboardPage() {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const user = useSelector((state: RootState) => state.auth.user);

  const [activeTab, setActiveTab] = React.useState<'ACTIVE' | 'COMPLETED'>(
    'ACTIVE',
  );
  const [searchQuery, setSearchQuery] = React.useState('');
  const [takingQuizId, setTakingQuizId] = React.useState<string | null>(null);
  const [selectedScorecardQuizId, setSelectedScorecardQuizId] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);

  const { data: quizzes, isLoading } = useListStudentQuizzesQuery(undefined, {
    pollingInterval: 15000, // Poll every 15s to update countdowns/live status
  });

  const [startQuiz, { isLoading: isStarting }] = useStartStudentQuizMutation();

  const handleLogout = async () => {
    await performLogout(dispatch);
    navigate('/login', { replace: true });
  };

  const handleStartOrResume = async (quiz: StudentQuizSummary) => {
    setActionError(null);
    try {
      await startQuiz(quiz.id).unwrap();
      setTakingQuizId(quiz.id);
    } catch (err: any) {
      const msg =
        err?.data?.message || err?.message || 'Failed to start quiz session.';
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
      <header className="border-b bg-card/60 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary font-bold shadow-sm">
              <GraduationCap className="w-6 h-6" />
            </div>
            <div>
              <div className="font-bold text-foreground text-base tracking-tight flex items-center gap-2">
                xConnect{' '}
                <span className="text-xs px-2 py-0.5 rounded-full bg-primary/10 text-primary font-semibold">
                  Student Portal
                </span>
              </div>
              <div className="text-[11px] text-muted-foreground">
                Assessments & Continuous Evaluation
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="hidden sm:flex flex-col text-right">
              <span className="text-xs font-semibold text-foreground">
                Student
              </span>
              <span className="text-[11px] text-muted-foreground font-mono">
                {user?.userId.slice(0, 8)}...
              </span>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={handleLogout}
              className="gap-1.5 text-xs text-muted-foreground hover:text-foreground"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Log out</span>
            </Button>
          </div>
        </div>
      </header>

      {/* Main Body */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Banner */}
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

        {/* Global Action Error Alert */}
        {actionError && (
          <Alert variant="destructive" className="py-2.5">
            <AlertCircle className="w-4 h-4" />
            <AlertDescription className="text-xs font-medium">
              {actionError}
            </AlertDescription>
          </Alert>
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
