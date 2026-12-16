import * as React from 'react';
import {
  useListQuizzesQuery,
  usePublishQuizMutation,
  useUnscheduleQuizMutation,
  useDeleteQuizMutation,
} from '../api/apiSlice';
import { type QuizSummary, QuizStatus } from '@xconnect/contracts';
import { TeacherNavbar } from '../components/layout/TeacherNavbar';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Badge } from '../components/ui/badge';
import { Alert, AlertDescription } from '../components/ui/alert';
import { QuizModal } from '../components/quiz/QuizModal';
import { AutoQuizCreatorModal } from '../components/quiz/AutoQuizCreatorModal';
import { QuizQuestionsModal } from '../components/quiz/QuizQuestionsModal';
import { QuizCancelModal } from '../components/quiz/QuizCancelModal';
import { TeacherQuizResultsModal } from '../components/quiz/TeacherQuizResultsModal';
import { useSearchParams } from 'react-router-dom';
import { TeacherQuestionBankSection } from '../components/quiz/TeacherQuestionBankSection';
import {
  Plus,
  Calendar,
  Clock,
  Users,
  Search,
  Trash2,
  Edit,
  Ban,
  FileQuestion,
  AlertCircle,
  Loader2,
  CheckCircle2,
  Layers,
  Award,
  CalendarCheck,
  BookOpen,
  Sparkles,
} from 'lucide-react';

export function TeacherQuizzesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') === 'bank' ? 'bank' : 'quizzes';

  const handleTabChange = (tab: 'quizzes' | 'bank') => {
    if (tab === 'bank') {
      setSearchParams({ tab: 'bank' });
    } else {
      setSearchParams({});
    }
  };

  // Filter and search state
  const [selectedFilter, setSelectedFilter] = React.useState<string>('ALL');
  const [searchQuery, setSearchQuery] = React.useState<string>('');
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = React.useState<string | null>(null);

  // Modals state
  const [isQuizModalOpen, setIsQuizModalOpen] = React.useState(false);
  const [isAutoCreatorOpen, setIsAutoCreatorOpen] = React.useState(false);
  const [editingQuiz, setEditingQuiz] = React.useState<QuizSummary | null>(null);
  const [reschedulingPastQuiz, setReschedulingPastQuiz] =
    React.useState<QuizSummary | null>(null);
  const [questionsModalQuizId, setQuestionsModalQuizId] = React.useState<string | null>(null);
  const [cancelModalQuiz, setCancelModalQuiz] = React.useState<QuizSummary | null>(null);
  const [resultsModalQuizId, setResultsModalQuizId] = React.useState<string | null>(null);

  // API Queries and Mutations
  const { data: quizzesData, isLoading } = useListQuizzesQuery({
    pageSize: 100,
  });
  const [publishQuiz, { isLoading: isPublishing }] = usePublishQuizMutation();
  const [unscheduleQuiz, { isLoading: isUnscheduling }] = useUnscheduleQuizMutation();
  const [deleteQuiz, { isLoading: isDeleting }] = useDeleteQuizMutation();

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

  // Handle Publish / Schedule
  const handlePublish = async (quiz: QuizSummary) => {
    setActionError(null);
    setActionSuccess(null);

    if (!quiz.questionCount || quiz.questionCount === 0) {
      setActionError(
        `Cannot schedule "${quiz.title}": Quiz must have at least 1 question. Click "Questions" to add questions.`,
      );
      return;
    }

    try {
      await publishQuiz(quiz.id).unwrap();
      setActionSuccess(`Quiz "${quiz.title}" has been scheduled successfully.`);
    } catch (err: any) {
      const msg = err?.data?.message || err?.message || 'Failed to schedule quiz.';
      setActionError(msg);
    }
  };

  // Handle Unschedule (Return to draft)
  const handleUnschedule = async (quiz: QuizSummary) => {
    if (
      !window.confirm(
        `Return scheduled quiz "${quiz.title}" to draft? Students will no longer see it until rescheduled.`,
      )
    ) {
      return;
    }

    setActionError(null);
    setActionSuccess(null);

    try {
      await unscheduleQuiz(quiz.id).unwrap();
      setActionSuccess(`Quiz "${quiz.title}" returned to draft.`);
    } catch (err: any) {
      const msg = err?.data?.message || err?.message || 'Failed to return quiz to draft.';
      setActionError(msg);
    }
  };

  // Handle Delete Draft
  const handleDeleteDraft = async (quiz: QuizSummary) => {
    if (!window.confirm(`Are you sure you want to delete draft "${quiz.title}"?`)) {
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

  const formatDateTime = (isoString?: string | null) => {
    if (!isoString) return 'Not scheduled (Draft)';
    try {
      const d = new Date(isoString);
      if (isNaN(d.getTime())) return 'Not scheduled (Draft)';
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
      {/* Top Persistent Navigation */}
      <TeacherNavbar currentTab="quizzes" />

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Primary Sub-Tabs: Quizzes vs Question Bank */}
        <div className="flex items-center gap-2 border-b border-border/80 pb-3">
          <button
            type="button"
            data-testid="tab-quizzes"
            onClick={() => handleTabChange('quizzes')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
              activeTab === 'quizzes'
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
            }`}
          >
            <FileQuestion className="w-4 h-4" />
            <span>Quiz Sessions & Drafts</span>
            {quizzes.length > 0 && (
              <span
                className={`text-xs px-2 py-0.5 rounded-full font-bold ${
                  activeTab === 'quizzes'
                    ? 'bg-primary-foreground/20 text-primary-foreground'
                    : 'bg-muted text-muted-foreground'
                }`}
              >
                {quizzes.length}
              </span>
            )}
          </button>

          <button
            type="button"
            data-testid="tab-question-bank"
            onClick={() => handleTabChange('bank')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
              activeTab === 'bank'
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            <span>Question Bank</span>
          </button>
        </div>

        {activeTab === 'bank' ? (
          <TeacherQuestionBankSection />
        ) : (
          <>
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

              <div className="flex items-center gap-2.5">
                <Button
                  variant="outline"
                  onClick={() => handleTabChange('bank')}
                  className="gap-2 font-semibold border-2"
                >
                  <BookOpen className="w-4 h-4" />
                  <span>Question Bank</span>
                </Button>

                <Button
                  variant="outline"
                  onClick={() => setIsAutoCreatorOpen(true)}
                  className="gap-2 font-semibold border-2 border-primary/40 text-primary hover:bg-primary/10"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Auto Quiz Creator</span>
                </Button>

                <Button
                  onClick={() => {
                    setEditingQuiz(null);
                    setReschedulingPastQuiz(null);
                    setIsQuizModalOpen(true);
                  }}
                  className="gap-2 border-2 border-primary font-semibold"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create New Quiz</span>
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

        {/* Filter and Search Bar (KPI cards removed) */}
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
                    ? 'bg-card text-foreground border-2 border-border font-semibold'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search Box */}
          <div className="relative w-full sm:w-72">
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

              return (
                <div
                  key={quiz.id}
                  className="bg-card border-2 border-border hover:border-primary/50 transition-colors rounded-2xl p-5 flex flex-col justify-between space-y-4 relative overflow-hidden"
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
                        <Badge
                          variant="outline"
                          className="text-[10px] text-primary border-primary/30"
                        >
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
                        <span>
                          Target: Year {quiz.batchYear} •{' '}
                          {quiz.subGroup ? `Group ${quiz.subGroup}` : 'All Students'}
                        </span>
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
                    {/* Questions Editor Button */}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setQuestionsModalQuizId(quiz.id)}
                      className="flex-1 text-xs gap-1.5"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>{isDraft ? 'Questions' : 'View Questions'}</span>
                    </Button>

                    {/* Edit Details Button (drafts) */}
                    {isDraft && (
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

                    {/* Reschedule Button (scheduled quizzes) */}
                    {isScheduled && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setEditingQuiz(quiz);
                          setReschedulingPastQuiz(null);
                          setIsQuizModalOpen(true);
                        }}
                        className="text-xs gap-1 border-primary/30 text-primary hover:bg-primary/10"
                        title="Reschedule Quiz"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        <span>Reschedule</span>
                      </Button>
                    )}

                    {/* Reschedule Button (completed / closed quizzes) */}
                    {isClosed && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setEditingQuiz(null);
                          setReschedulingPastQuiz(quiz);
                          setIsQuizModalOpen(true);
                        }}
                        className="text-xs gap-1 border-primary/30 text-primary hover:bg-primary/10"
                        title="Reschedule Past Quiz for Absent or Selected Students"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        <span>Reschedule</span>
                      </Button>
                    )}

                    {/* Return to Draft Button (scheduled quizzes) */}
                    {isScheduled && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleUnschedule(quiz)}
                        disabled={isUnscheduling}
                        className="text-xs text-muted-foreground hover:text-foreground"
                        title="Return to draft"
                      >
                        <span>Return to draft</span>
                      </Button>
                    )}

                    {/* Schedule / Publish Action (for drafts) */}
                    {isDraft && (
                      <Button
                        size="sm"
                        onClick={() => {
                          if (!quiz.questionCount || quiz.questionCount === 0) {
                            setActionError(`Quiz "${quiz.title}" needs at least one question before it can be scheduled. Click "Questions" to add.`);
                            return;
                          }
                          if (!quiz.startsAt || !quiz.durationMinutes) {
                            setEditingQuiz(quiz);
                            setIsQuizModalOpen(true);
                            return;
                          }
                          handlePublish(quiz);
                        }}
                        disabled={isPublishing}
                        className="text-xs gap-1 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                        title="Schedule Quiz to Students"
                      >
                        <CalendarCheck className="w-3 h-3" />
                        <span>Schedule</span>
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
          </>
        )}
      </main>

      {/* Modals */}
      <QuizModal
        isOpen={isQuizModalOpen}
        onClose={() => {
          setIsQuizModalOpen(false);
          setEditingQuiz(null);
          setReschedulingPastQuiz(null);
        }}
        quiz={editingQuiz}
        reschedulePastQuiz={reschedulingPastQuiz}
        onOpenQuestions={(id) => setQuestionsModalQuizId(id)}
      />

      <AutoQuizCreatorModal
        isOpen={isAutoCreatorOpen}
        onClose={() => setIsAutoCreatorOpen(false)}
      />

      {questionsModalQuizId && (
        <QuizQuestionsModal
          isOpen={!!questionsModalQuizId}
          quizId={questionsModalQuizId}
          onClose={() => setQuestionsModalQuizId(null)}
        />
      )}

      {cancelModalQuiz && (
        <QuizCancelModal
          isOpen={!!cancelModalQuiz}
          quizId={cancelModalQuiz.id}
          quizTitle={cancelModalQuiz.title}
          onClose={() => setCancelModalQuiz(null)}
        />
      )}

      {resultsModalQuizId && (
        <TeacherQuizResultsModal
          isOpen={!!resultsModalQuizId}
          quizId={resultsModalQuizId}
          onClose={() => setResultsModalQuizId(null)}
        />
      )}
    </div>
  );
}
