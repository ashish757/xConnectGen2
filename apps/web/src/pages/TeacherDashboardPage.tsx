import * as React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import type { RootState, AppDispatch } from '../store/store';
import { performLogout } from '../api/sessionManager';
import {
  useListQuizzesQuery,
  usePublishQuizMutation,
  useDeleteQuizMutation,
  useGetTeacherLecturesTodayQuery,
  useGetTeacherLecturesPendingQuery,
} from '../api/apiSlice';
import { type QuizSummary, QuizStatus, AttendanceState } from '@xconnect/contracts';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Badge } from '../components/ui/badge';
import { Alert, AlertDescription } from '../components/ui/alert';
import { QuizModal } from '../components/quiz/QuizModal';
import { QuizQuestionsModal } from '../components/quiz/QuizQuestionsModal';
import { QuizCancelModal } from '../components/quiz/QuizCancelModal';
import { TeacherQuizResultsModal } from '../components/quiz/TeacherQuizResultsModal';
import {
  Plus,
  BookOpen,
  Calendar,
  Clock,
  Users,
  Search,
  Trash2,
  Edit,
  Send,
  Ban,
  FileQuestion,
  AlertCircle,
  Loader2,
  CheckCircle2,
  Layers,
  GraduationCap,
  LogOut,
  Award,
  AlertTriangle,
  MapPin,
  ExternalLink,
  FileSpreadsheet,
} from 'lucide-react';

export function TeacherDashboardPage() {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const user = useSelector((state: RootState) => state.auth.user);

  // Filter and search state
  const [selectedFilter, setSelectedFilter] = React.useState<string>('ALL');
  const [searchQuery, setSearchQuery] = React.useState<string>('');
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = React.useState<string | null>(null);

  // Modals state
  const [isQuizModalOpen, setIsQuizModalOpen] = React.useState(false);
  const [editingQuiz, setEditingQuiz] = React.useState<QuizSummary | null>(null);

  const [questionsModalQuizId, setQuestionsModalQuizId] = React.useState<string | null>(null);

  const [cancelModalQuiz, setCancelModalQuiz] = React.useState<QuizSummary | null>(null);
  const [resultsModalQuizId, setResultsModalQuizId] = React.useState<string | null>(null);

  // API Queries and Mutations
  const { data: quizzesData, isLoading } = useListQuizzesQuery({
    pageSize: 100,
  });
  const { data: todayLectures, isLoading: isLoadingToday } = useGetTeacherLecturesTodayQuery();
  const { data: pendingLectures } = useGetTeacherLecturesPendingQuery();
  const [publishQuiz, { isLoading: isPublishing }] = usePublishQuizMutation();
  const [deleteQuiz, { isLoading: isDeleting }] = useDeleteQuizMutation();

  const handleLogout = async () => {
    await performLogout(dispatch);
    navigate('/login', { replace: true });
  };

  const quizzes = quizzesData?.items || [];

  // Filter quizzes
  const filteredQuizzes = React.useMemo(() => {
    return quizzes.filter((q) => {
      // Status / derived state filter
      if (selectedFilter === 'DRAFT' && q.status !== QuizStatus.DRAFT) {
        return false;
      }
      if (selectedFilter === 'SCHEDULED' && q.derivedState !== 'SCHEDULED') {
        return false;
      }
      if (selectedFilter === 'LIVE' && q.derivedState !== 'LIVE') {
        return false;
      }
      if (selectedFilter === 'CLOSED' && q.derivedState !== 'CLOSED') {
        return false;
      }
      if (selectedFilter === 'CANCELLED' && q.status !== QuizStatus.CANCELLED) {
        return false;
      }

      // Search query filter (title or batchCode)
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const matchesTitle = q.title.toLowerCase().includes(query);
        const matchesBatch = q.batchCode.toLowerCase().includes(query);
        if (!matchesTitle && !matchesBatch) return false;
      }

      return true;
    });
  }, [quizzes, selectedFilter, searchQuery]);

  // Statistics
  const stats = React.useMemo(() => {
    let live = 0;
    let scheduled = 0;
    let drafts = 0;
    let closed = 0;
    for (const q of quizzes) {
      if (q.status === QuizStatus.DRAFT) drafts++;
      else if (q.derivedState === 'LIVE') live++;
      else if (q.derivedState === 'SCHEDULED') scheduled++;
      else if (q.derivedState === 'CLOSED') closed++;
    }
    return { total: quizzes.length, live, scheduled, drafts, closed };
  }, [quizzes]);

  // Handle Publish
  const handlePublish = async (quiz: QuizSummary) => {
    setActionError(null);
    setActionSuccess(null);

    if (!quiz.questionCount || quiz.questionCount === 0) {
      setActionError(`Cannot publish "${quiz.title}": Quiz must have at least 1 question. Click "Questions" to add questions.`);
      return;
    }

    try {
      await publishQuiz(quiz.id).unwrap();
      setActionSuccess(`Quiz "${quiz.title}" published successfully! It is now scheduled for students.`);
    } catch (err: any) {
      const msg = err?.data?.message || err?.message || 'Failed to publish quiz.';
      setActionError(msg);
    }
  };

  // Handle Delete Draft
  const handleDeleteDraft = async (quiz: QuizSummary) => {
    if (!window.confirm(`Are you sure you want to permanently delete draft "${quiz.title}"?`)) {
      return;
    }

    setActionError(null);
    setActionSuccess(null);

    try {
      await deleteQuiz(quiz.id).unwrap();
      setActionSuccess(`Draft "${quiz.title}" was deleted.`);
    } catch (err: any) {
      const msg = err?.data?.message || err?.message || 'Failed to delete quiz.';
      setActionError(msg);
    }
  };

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
      {/* Top Navigation */}
      <header className="border-b bg-card/60 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary font-bold shadow-sm">
              <GraduationCap className="w-6 h-6" />
            </div>
            <div>
              <div className="font-bold text-foreground text-base tracking-tight flex items-center gap-2">
                xConnect <span className="text-xs px-2 py-0.5 rounded-full bg-primary/10 text-primary font-semibold">Teacher Studio</span>
              </div>
              <div className="text-[11px] text-muted-foreground">
                Faculty Academic & Evaluation Hub
              </div>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-1 border rounded-lg p-1 bg-muted/30 text-xs">
            <button
              onClick={() => {
                document.getElementById('today-schedule-section')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="px-3 py-1 rounded-md text-muted-foreground hover:text-foreground font-medium transition-colors"
            >
              Today's Schedule
            </button>
            <button
              onClick={() => {
                document.getElementById('quiz-studio-section')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="px-3 py-1 rounded-md text-muted-foreground hover:text-foreground font-medium transition-colors"
            >
              Quizzes & Tests
            </button>
            <button
              onClick={() => navigate('/teacher/reports')}
              className="px-3 py-1 rounded-md text-muted-foreground hover:text-foreground font-medium transition-colors"
            >
              Reports
            </button>
            <button
              onClick={() => navigate('/teacher/timetable')}
              className="px-3 py-1 rounded-md text-muted-foreground hover:text-foreground font-medium transition-colors"
            >
              Timetable
            </button>
          </nav>

          <div className="flex items-center gap-4">
            <div className="hidden sm:flex flex-col text-right">
              <span className="text-xs font-semibold text-foreground">
                Faculty Portal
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

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Banner & Welcome */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-gradient-to-r from-primary/10 via-primary/5 to-transparent p-6 rounded-2xl border">
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
              Faculty Academic Hub
            </h1>
            <p className="text-sm text-muted-foreground">
              Daily lecture attendance tracking, institutional reports, and continuous evaluation studio.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              onClick={() => navigate('/teacher/reports')}
              className="gap-2 shadow-sm font-semibold"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              <span>Official Reports</span>
            </Button>
            <Button
              variant="outline"
              onClick={() => navigate('/teacher/timetable')}
              className="gap-2 shadow-sm font-semibold"
            >
              <Calendar className="w-4 h-4 text-primary" />
              <span>Weekly Timetable</span>
            </Button>
          </div>
        </div>

        {/* Global Action Alerts */}
        {actionError && (
          <Alert variant="destructive" className="animate-in fade-in">
            <AlertCircle className="w-4 h-4" />
            <AlertDescription className="text-xs font-medium">
              {actionError}
            </AlertDescription>
          </Alert>
        )}
        {actionSuccess && (
          <Alert className="animate-in fade-in border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <AlertDescription className="text-xs font-medium">
              {actionSuccess}
            </AlertDescription>
          </Alert>
        )}

        {/* Pending Unmarked Lectures Alert Banner */}
        {Array.isArray(pendingLectures) && pendingLectures.length > 0 && (
          <div className="border border-amber-300 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/20 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3">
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
                className="text-xs font-semibold shrink-0 border-amber-300 bg-white/60 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200"
              >
                View All Unmarked
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1">
              {pendingLectures.slice(0, 3).map((lec) => {
                const blockSize = (lec as any).blockSize || 1;
                const blockIndex = (lec as any).blockIndex || 0;
                const startPeriod = blockIndex > 0 ? lec.periodNumber - (blockIndex - 1) : lec.periodNumber;
                const endPeriod = startPeriod + blockSize - 1;
                const periodLabel = blockSize > 1 ? `P${startPeriod}-P${endPeriod}` : `Period ${lec.periodNumber}`;
                const rawSection = (lec as any).sectionCode
                  ? (lec as any).sectionPartition
                    ? `${(lec as any).sectionPartition}:${(lec as any).sectionCode}`
                    : (lec as any).sectionCode
                  : lec.subGroupKey;
                const section = rawSection && rawSection !== 'ALL' ? rawSection.replace(/,/g, ' + ') : null;
                const room = (lec as any).roomLabel || lec.room;

                return (
                  <div
                    key={lec.id}
                    className="p-3 bg-white/80 dark:bg-card border border-amber-200/80 dark:border-amber-900/60 rounded-xl flex items-center justify-between gap-2 shadow-2xs"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-foreground truncate">
                        <span>{lec.subjectCode}</span>
                        <span className="text-muted-foreground font-normal">({lec.batchCode})</span>
                      </div>
                      <div className="text-[11px] text-muted-foreground flex flex-wrap items-center gap-1">
                        <span>{lec.lectureDate}</span>
                        <span>•</span>
                        <span className="font-mono font-semibold">{periodLabel}</span>
                        {section && (
                          <span className="font-mono px-1 py-0.2 rounded bg-muted text-primary text-[10px] font-bold">
                            [{section}]
                          </span>
                        )}
                        {room && (
                          <span className="text-[10px] text-muted-foreground">
                            • {room}
                          </span>
                        )}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      onClick={() => navigate(`/teacher/attendance/${lec.id}`)}
                      className="h-7 text-[11px] px-2.5 bg-amber-600 hover:bg-amber-700 text-white shrink-0"
                    >
                      Mark Now
                    </Button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Section 1: Today's Schedule & Attendance */}
        <section id="today-schedule-section" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
                  <Calendar className="w-5 h-5 text-primary" />
                  <span>Today's Schedule & Attendance</span>
                </h2>
                <Badge variant="outline" className="text-xs">
                  {new Date().toLocaleDateString('en-US', {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                  })}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                Mark attendance per lecture session. Records remain editable until 23:59 IST today.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate('/teacher/reports')}
                className="gap-1.5 text-xs text-muted-foreground hover:text-foreground"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                <span>Attendance Reports</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate('/teacher/timetable')}
                className="gap-1.5 text-xs text-muted-foreground hover:text-foreground"
              >
                <Calendar className="w-3.5 h-3.5 text-primary" />
                <span>Weekly Timetable</span>
              </Button>
            </div>
          </div>

          {isLoadingToday ? (
            <div className="p-12 text-center text-muted-foreground flex flex-col items-center gap-3 bg-card border rounded-2xl">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
              <span className="text-xs font-medium">Loading today's lecture schedule...</span>
            </div>
          ) : !Array.isArray(todayLectures) || todayLectures.length === 0 ? (
            <div className="p-8 text-center text-muted-foreground bg-card border rounded-2xl space-y-2">
              <Calendar className="w-8 h-8 mx-auto text-muted-foreground/40" />
              <p className="text-sm font-semibold text-foreground">No Lectures Scheduled Today</p>
              <p className="text-xs max-w-sm mx-auto">
                You have no assigned class sessions scheduled for today. Check your weekly timetable for upcoming lectures.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate('/teacher/timetable')}
                className="text-xs mt-2"
              >
                View Full Timetable
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {todayLectures.map((lec) => {
                const isMarked = lec.attendanceState === AttendanceState.MARKED_EDITABLE;
                const isLocked = lec.attendanceState === AttendanceState.LOCKED;
                const isUnmarked = !isMarked && !isLocked;

                const blockSize = (lec as any).blockSize || 1;
                const blockIndex = (lec as any).blockIndex || 0;
                const startPeriod = blockIndex > 0 ? lec.periodNumber - (blockIndex - 1) : lec.periodNumber;
                const endPeriod = startPeriod + blockSize - 1;
                const periodLabel = blockSize > 1 ? `Periods ${startPeriod}-${endPeriod} (${blockSize} periods)` : `Period ${lec.periodNumber}`;
                const rawSection = (lec as any).sectionCode
                  ? (lec as any).sectionPartition
                    ? `${(lec as any).sectionPartition}:${(lec as any).sectionCode}`
                    : (lec as any).sectionCode
                  : lec.subGroupKey;
                const section = rawSection && rawSection !== 'ALL' ? rawSection.replace(/,/g, ' + ') : null;
                const room = (lec as any).roomLabel || lec.room;

                return (
                  <div
                    key={lec.id}
                    className={`p-5 rounded-2xl border bg-card transition-all shadow-xs flex flex-col justify-between space-y-4 hover:border-primary/40 ${
                      isUnmarked ? 'border-amber-200 dark:border-amber-900/60 ring-1 ring-amber-500/10' : ''
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="outline" className="font-mono text-xs font-bold">
                          {periodLabel}
                        </Badge>

                        {isLocked ? (
                          <Badge variant="outline" className="bg-muted text-muted-foreground text-[10px]">
                            Locked (Final)
                          </Badge>
                        ) : isMarked ? (
                          <Badge variant="outline" className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-300 text-[10px]">
                            Marked
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-300 text-[10px]">
                            Unmarked
                          </Badge>
                        )}
                      </div>

                      <div>
                        <div className="text-base font-bold text-foreground">
                          {lec.subjectCode}
                        </div>
                        <div className="text-xs text-muted-foreground line-clamp-1">
                          {lec.subjectName}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground pt-1 border-t">
                        <span className="flex items-center gap-1 font-semibold text-foreground">
                          <Users className="w-3.5 h-3.5 text-muted-foreground" />
                          <span>{lec.batchCode}</span>
                          {section && (
                            <Badge variant="outline" className="ml-1 text-[10px] uppercase font-bold text-primary font-mono">
                              {section}
                            </Badge>
                          )}
                        </span>
                        <span className="flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5" />
                          <span>{room || 'Room TBA'}</span>
                        </span>
                      </div>
                    </div>

                    <div className="pt-2">
                      {isLocked ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => navigate(`/teacher/attendance/${lec.id}`)}
                          className="w-full text-xs font-semibold gap-1.5"
                        >
                          <span>View Attendance Record</span>
                          <ExternalLink className="w-3 h-3" />
                        </Button>
                      ) : isMarked ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => navigate(`/teacher/attendance/${lec.id}`)}
                          className="w-full text-xs font-semibold gap-1.5 border-emerald-300 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10"
                        >
                          <Edit className="w-3 h-3" />
                          <span>Edit Attendance (until 23:59 IST)</span>
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          onClick={() => navigate(`/teacher/attendance/${lec.id}`)}
                          className="w-full text-xs font-semibold gap-1.5 bg-amber-600 hover:bg-amber-700 text-white shadow-xs"
                        >
                          <span>Mark Attendance Now</span>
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

        {/* Section 2: Quiz Authoring & Sessions */}
        <section id="quiz-studio-section" className="space-y-6 pt-4 border-t">
          {/* Banner & Welcome */}
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-gradient-to-r from-primary/10 via-primary/5 to-transparent p-6 rounded-2xl border">
            <div className="space-y-1">
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
                Quiz Authoring & Sessions
              </h1>
              <p className="text-sm text-muted-foreground">
                Create, configure, publish and manage interactive timed assessments for your batches.
              </p>
            </div>

            <div className="flex items-center gap-3">
              <Button
                onClick={() => {
                  setEditingQuiz(null);
                  setIsQuizModalOpen(true);
                }}
                className="gap-2 shadow-sm font-semibold"
              >
                <Plus className="w-4 h-4" />
                <span>Create New Quiz</span>
              </Button>
            </div>
          </div>

        {/* Metrics Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="bg-card border rounded-xl p-4 space-y-1 shadow-sm">
            <div className="flex items-center justify-between text-muted-foreground text-xs font-medium">
              <span>Live Right Now</span>
              <span className="flex h-2 w-2 relative">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
            </div>
            <div className="text-2xl font-bold text-foreground">
              {stats.live}
            </div>
            <div className="text-[11px] text-muted-foreground">Active student sessions</div>
          </div>

          <div className="bg-card border rounded-xl p-4 space-y-1 shadow-sm">
            <div className="text-muted-foreground text-xs font-medium flex items-center justify-between">
              <span>Upcoming</span>
              <Calendar className="w-3.5 h-3.5 text-sky-500" />
            </div>
            <div className="text-2xl font-bold text-foreground">
              {stats.scheduled}
            </div>
            <div className="text-[11px] text-muted-foreground">Scheduled quizzes</div>
          </div>

          <div className="bg-card border rounded-xl p-4 space-y-1 shadow-sm">
            <div className="text-muted-foreground text-xs font-medium flex items-center justify-between">
              <span>Drafts</span>
              <BookOpen className="w-3.5 h-3.5 text-amber-500" />
            </div>
            <div className="text-2xl font-bold text-foreground">
              {stats.drafts}
            </div>
            <div className="text-[11px] text-muted-foreground">Unpublished drafts</div>
          </div>

          <div className="bg-card border rounded-xl p-4 space-y-1 shadow-sm">
            <div className="text-muted-foreground text-xs font-medium flex items-center justify-between">
              <span>Total Managed</span>
              <FileQuestion className="w-3.5 h-3.5 text-primary" />
            </div>
            <div className="text-2xl font-bold text-foreground">
              {stats.total}
            </div>
            <div className="text-[11px] text-muted-foreground">All time quizzes</div>
          </div>
        </div>

        {/* Filter and Search Bar */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
          {/* Status Tabs */}
          <div className="flex items-center gap-1.5 p-1 bg-muted/50 rounded-xl border overflow-x-auto text-xs font-medium">
            {[
              { id: 'ALL', label: 'All Quizzes' },
              { id: 'DRAFT', label: 'Drafts' },
              { id: 'SCHEDULED', label: 'Scheduled' },
              { id: 'LIVE', label: 'Live' },
              { id: 'CLOSED', label: 'Closed' },
              { id: 'CANCELLED', label: 'Cancelled' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setSelectedFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors ${
                  selectedFilter === tab.id
                    ? 'bg-card text-foreground shadow-sm font-semibold'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search Box */}
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search by title or batch..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 h-9 text-xs"
            />
          </div>
        </div>

        {/* Quizzes Grid / List */}
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-20 text-muted-foreground gap-3">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
            <p className="text-sm">Loading your quizzes...</p>
          </div>
        ) : filteredQuizzes.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center rounded-2xl border border-dashed bg-card/30 p-8">
            <div className="w-12 h-12 rounded-2xl bg-muted flex items-center justify-center text-muted-foreground mb-3">
              <FileQuestion className="w-6 h-6" />
            </div>
            <h3 className="text-base font-semibold text-foreground">
              {searchQuery || selectedFilter !== 'ALL'
                ? 'No quizzes match your filter'
                : 'No quizzes yet'}
            </h3>
            <p className="text-xs text-muted-foreground mt-1 max-w-sm">
              {searchQuery || selectedFilter !== 'ALL'
                ? 'Try adjusting your search criteria or switching to a different status filter.'
                : 'Get started by creating your first quiz draft. Once configured, you can add questions and publish it.'}
            </p>
            {!searchQuery && selectedFilter === 'ALL' && (
              <Button
                onClick={() => {
                  setEditingQuiz(null);
                  setIsQuizModalOpen(true);
                }}
                size="sm"
                className="mt-4 gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Your First Quiz</span>
              </Button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredQuizzes.map((quiz) => {
              const isDraft = quiz.status === QuizStatus.DRAFT;
              const isScheduled = quiz.derivedState === 'SCHEDULED';
              const isLive = quiz.derivedState === 'LIVE';
              const isClosed = quiz.derivedState === 'CLOSED';
              const isCancelled = quiz.status === QuizStatus.CANCELLED;

              const isEditable = isDraft || isScheduled;

              return (
                <div
                  key={quiz.id}
                  className="bg-card border rounded-2xl p-5 flex flex-col justify-between space-y-4 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden"
                >
                  {/* Top Bar: Status Badge */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {isDraft && (
                        <Badge
                          variant="secondary"
                          className="bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30 text-[11px]"
                        >
                          Draft
                        </Badge>
                      )}
                      {isScheduled && (
                        <Badge
                          variant="secondary"
                          className="bg-sky-500/15 text-sky-700 dark:text-sky-400 border-sky-500/30 text-[11px]"
                        >
                          Scheduled
                        </Badge>
                      )}
                      {isLive && (
                        <Badge
                          variant="secondary"
                          className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 text-[11px] flex items-center gap-1"
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                          Live Now
                        </Badge>
                      )}
                      {isClosed && (
                        <Badge
                          variant="secondary"
                          className="bg-zinc-500/15 text-zinc-700 dark:text-zinc-400 border-zinc-500/30 text-[11px]"
                        >
                          Closed
                        </Badge>
                      )}
                      {isCancelled && (
                        <Badge
                          variant="secondary"
                          className="bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30 text-[11px]"
                        >
                          Cancelled
                        </Badge>
                      )}

                      <Badge variant="outline" className="text-[10px] font-mono">
                        {quiz.batchCode}
                      </Badge>

                      {quiz.subGroup && (
                        <Badge variant="outline" className="text-[10px] text-primary border-primary/30">
                          {quiz.subGroup}
                        </Badge>
                      )}
                    </div>

                    <div className="text-[11px] font-mono text-muted-foreground flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {quiz.durationMinutes}m
                    </div>
                  </div>

                  {/* Title & Metadata */}
                  <div className="space-y-2">
                    <h3 className="font-bold text-foreground text-base tracking-tight line-clamp-2">
                      {quiz.title}
                    </h3>

                    <div className="space-y-1 text-xs text-muted-foreground">
                      <div className="flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-muted-foreground/70" />
                        <span>Starts: {formatDateTime(quiz.startsAt)}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-muted-foreground/70" />
                        <span>Target: Year {quiz.batchYear} • {quiz.subGroup ? `Group ${quiz.subGroup}` : 'All Students'}</span>
                      </div>
                    </div>
                  </div>

                  {/* Questions count pill */}
                  <div className="flex items-center justify-between text-xs pt-1 border-t">
                    <span className="text-muted-foreground font-medium flex items-center gap-1.5">
                      <FileQuestion className="w-3.5 h-3.5" />
                      {typeof quiz.questionCount === 'number'
                        ? `${quiz.questionCount} Questions`
                        : 'Questions configured'}
                    </span>

                    {/* Question Setup Prompt */}
                    {isDraft && (!quiz.questionCount || quiz.questionCount === 0) && (
                      <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                        Needs questions
                      </span>
                    )}
                  </div>

                  {/* Action Buttons */}
                  <div className="flex items-center gap-2 pt-2 border-t">
                    {/* Questions Editor Button (always accessible for inspecting or authoring) */}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setQuestionsModalQuizId(quiz.id)}
                      className="flex-1 text-xs gap-1.5"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>{isDraft ? 'Questions' : 'View Questions'}</span>
                    </Button>

                    {/* Edit Metadata Button */}
                    {isEditable && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setEditingQuiz(quiz);
                          setIsQuizModalOpen(true);
                        }}
                        className="px-2 text-xs text-muted-foreground hover:text-foreground"
                        title="Edit Quiz Details"
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </Button>
                    )}

                    {/* Publish Action (for drafts) */}
                    {isDraft && (
                      <Button
                        size="sm"
                        onClick={() => handlePublish(quiz)}
                        disabled={isPublishing}
                        className="text-xs gap-1 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                        title="Publish Quiz to Students"
                      >
                        <Send className="w-3 h-3" />
                        <span>Publish</span>
                      </Button>
                    )}

                    {/* Cancel Action (for scheduled and live quizzes) */}
                    {(isScheduled || isLive) && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setCancelModalQuiz(quiz)}
                        className="px-2 text-xs text-destructive hover:bg-destructive/10"
                        title="Cancel Quiz"
                      >
                        <Ban className="w-3.5 h-3.5" />
                      </Button>
                    )}

                    {/* Results & Key Correction Action (for live or closed quizzes) */}
                    {(isLive || isClosed) && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setResultsModalQuizId(quiz.id)}
                        className="text-xs gap-1.5 border-primary/30 text-primary hover:bg-primary/10 font-semibold"
                        title="View Results & Answer Key Analytics"
                      >
                        <Award className="w-3.5 h-3.5" />
                        <span>Results</span>
                      </Button>
                    )}

                    {/* Delete Action (for drafts) */}
                    {isDraft && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDeleteDraft(quiz)}
                        disabled={isDeleting}
                        className="px-2 text-xs text-destructive hover:bg-destructive/10"
                        title="Delete Draft"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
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

      {/* Modals */}
      <QuizModal
        isOpen={isQuizModalOpen}
        onClose={() => {
          setIsQuizModalOpen(false);
          setEditingQuiz(null);
        }}
        quiz={editingQuiz}
      />

      {questionsModalQuizId && (
        <QuizQuestionsModal
          isOpen={Boolean(questionsModalQuizId)}
          onClose={() => setQuestionsModalQuizId(null)}
          quizId={questionsModalQuizId}
        />
      )}

      {cancelModalQuiz && (
        <QuizCancelModal
          isOpen={Boolean(cancelModalQuiz)}
          onClose={() => setCancelModalQuiz(null)}
          quizId={cancelModalQuiz.id}
          quizTitle={cancelModalQuiz.title}
        />
      )}

      {resultsModalQuizId && (
        <TeacherQuizResultsModal
          isOpen={Boolean(resultsModalQuizId)}
          onClose={() => setResultsModalQuizId(null)}
          quizId={resultsModalQuizId}
        />
      )}
    </div>
  );
}
