import { useState } from 'react';
import {
  useGetQuizQuery,
  useRemoveQuizQuestionMutation,
  useReorderQuizQuestionsMutation,
} from '../../api/apiSlice';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Alert, AlertDescription } from '../ui/alert';
import { MathText } from '@xconnect/ui';
import { AddQuestionsFromBankModal } from './AddQuestionsFromBankModal';
import {
  X,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowUp,
  ArrowDown,
  BookOpen,
  History,
} from 'lucide-react';
import { QuizStatus } from '@xconnect/contracts';

interface QuizQuestionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  quizId: string;
}

export function QuizQuestionsModal({
  isOpen,
  onClose,
  quizId,
}: QuizQuestionsModalProps) {
  const {
    data: quiz,
    isLoading: isLoadingQuiz,
    refetch,
  } = useGetQuizQuery(quizId, {
    skip: !isOpen || !quizId,
  });

  const [removeQuestion, { isLoading: isRemoving }] =
    useRemoveQuizQuestionMutation();
  const [reorderQuestions, { isLoading: isReordering }] =
    useReorderQuizQuestionsMutation();

  const [isBankModalOpen, setIsBankModalOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const isDraft = quiz?.status === QuizStatus.DRAFT;
  const questions = quiz?.questions || [];
  const existingBankIds = questions
    .map((q) => q.bankQuestionId)
    .filter((id): id is string => Boolean(id));

  // Remove question handler
  const handleRemove = async (questionId: string, position: number) => {
    if (!isDraft) return;
    if (
      !window.confirm(
        `Are you sure you want to remove Question ${position} from this quiz?`,
      )
    ) {
      return;
    }

    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await removeQuestion({ quizId, questionId }).unwrap();
      setSuccessMsg(`Question ${position} removed successfully.`);
    } catch (err: any) {
      const msg =
        err?.data?.message || err?.message || 'Failed to remove question.';
      setErrorMsg(msg);
    }
  };

  // Move Question Up/Down
  const handleMove = async (index: number, direction: 'UP' | 'DOWN') => {
    if (!isDraft) return;
    const targetIndex = direction === 'UP' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= questions.length) return;

    setErrorMsg(null);
    setSuccessMsg(null);

    // Swap IDs in order
    const newOrder = questions.map((q) => q.id);
    const temp = newOrder[index];
    newOrder[index] = newOrder[targetIndex];
    newOrder[targetIndex] = temp;

    try {
      await reorderQuestions({
        quizId,
        questionIds: newOrder,
      }).unwrap();
    } catch (err: any) {
      const msg =
        err?.data?.message || err?.message || 'Failed to reorder questions.';
      setErrorMsg(msg);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
        <div className="relative w-full max-w-4xl max-h-[92vh] rounded-2xl bg-card border border-border shadow-2xl flex flex-col overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-border px-5 py-4 bg-muted/20 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-primary/10 text-primary">
                <BookOpen className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-bold text-foreground">
                  Quiz Questions
                </h2>
                <p className="text-xs text-muted-foreground">
                  {quiz?.title || 'Loading...'} •{' '}
                  <span className="font-semibold text-foreground">
                    {questions.length} questions
                  </span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {isDraft && (
                <Button
                  onClick={() => setIsBankModalOpen(true)}
                  disabled={questions.length >= 100}
                  className="gap-1.5 text-xs font-semibold"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Questions from Bank</span>
                </Button>
              )}

              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Banner if non-draft */}
          {!isDraft && quiz && (
            <div className="px-5 py-2.5 bg-amber-500/10 border-b border-amber-500/20 text-amber-700 dark:text-amber-400 text-xs font-medium flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-500" />
              <span>
                This quiz is <strong className="uppercase">{quiz.status}</strong>.
                Questions can only be added, removed, or reordered while the quiz is in <strong>DRAFT</strong> status.
              </span>
            </div>
          )}

          {/* Feedback alerts */}
          {(errorMsg || successMsg) && (
            <div className="px-5 pt-3">
              {errorMsg && (
                <Alert variant="destructive">
                  <AlertCircle className="w-4 h-4" />
                  <AlertDescription className="text-xs font-medium">
                    {errorMsg}
                  </AlertDescription>
                </Alert>
              )}
              {successMsg && (
                <Alert className="border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <AlertDescription className="text-xs font-medium">
                    {successMsg}
                  </AlertDescription>
                </Alert>
              )}
            </div>
          )}

          {/* Question List Body */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {isLoadingQuiz ? (
              <div className="py-16 text-center space-y-2">
                <Loader2 className="w-8 h-8 animate-spin text-primary mx-auto" />
                <p className="text-xs text-muted-foreground">Loading questions...</p>
              </div>
            ) : questions.length === 0 ? (
              <div className="py-16 text-center space-y-3 border-2 border-dashed border-border rounded-xl">
                <BookOpen className="w-12 h-12 text-muted-foreground/30 mx-auto" />
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-foreground">
                    No questions added yet
                  </h3>
                  <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                    A quiz needs at least 1 question to be scheduled. Import questions from the academic question bank.
                  </p>
                </div>
                {isDraft && (
                  <Button
                    onClick={() => setIsBankModalOpen(true)}
                    className="gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Select Questions from Bank</span>
                  </Button>
                )}
              </div>
            ) : (
              questions.map((q, idx) => {
                const isFromBank = Boolean(q.bankQuestionId);

                return (
                  <div
                    key={q.id}
                    className="rounded-xl border border-border bg-card p-4 space-y-3 shadow-2xs hover:border-primary/30 transition-all"
                  >
                    {/* Header Row: Q Number, Bank vs Legacy Badge, Move & Remove Controls */}
                    <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-2.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold font-mono px-2 py-0.5 rounded bg-primary/10 text-primary">
                          Question {q.position || idx + 1}
                        </span>

                        {isFromBank ? (
                          <Badge
                            variant="secondary"
                            className="text-[10px] gap-1 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20"
                          >
                            <BookOpen className="w-3 h-3" />
                            <span>From Bank</span>
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="text-[10px] gap-1 text-muted-foreground border-border"
                          >
                            <History className="w-3 h-3" />
                            <span>Legacy</span>
                          </Badge>
                        )}
                      </div>

                      {isDraft && (
                        <div className="flex items-center gap-1">
                          {/* Move Up */}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleMove(idx, 'UP')}
                            disabled={idx === 0 || isReordering}
                            title="Move Question Up"
                            className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </Button>

                          {/* Move Down */}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleMove(idx, 'DOWN')}
                            disabled={idx === questions.length - 1 || isReordering}
                            title="Move Question Down"
                            className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </Button>

                          {/* Remove */}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleRemove(q.id, q.position || idx + 1)}
                            disabled={isRemoving}
                            title="Remove Question from Quiz"
                            className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      )}
                    </div>

                    {/* Question Statement rendered with KaTeX */}
                    <div className="text-sm font-semibold text-foreground leading-relaxed">
                      <MathText content={q.text} />
                    </div>

                    {/* Options Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs">
                      {q.options?.map((opt, optIdx) => (
                        <div
                          key={opt.id}
                          className={`p-2.5 rounded-lg border flex items-center justify-between gap-2 ${
                            opt.isCorrect
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 font-medium'
                              : 'border-border/60 bg-muted/20 text-foreground'
                          }`}
                        >
                          <div className="flex items-center gap-2 flex-1 min-w-0">
                            <span className="font-mono font-bold text-[11px] text-muted-foreground w-4">
                              {String.fromCharCode(65 + optIdx)}.
                            </span>
                            <div className="flex-1 min-w-0">
                              <MathText content={opt.text} />
                            </div>
                          </div>
                          {opt.isCorrect && (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between border-t border-border px-5 py-3.5 bg-muted/10 shrink-0">
            <div className="text-xs text-muted-foreground">
              Total questions: <strong className="text-foreground">{questions.length}</strong> / 100 max
            </div>

            <div className="flex items-center gap-2">
              <Button type="button" onClick={onClose}>
                Done
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Select Questions from Bank Modal */}
      <AddQuestionsFromBankModal
        isOpen={isBankModalOpen}
        onClose={() => setIsBankModalOpen(false)}
        quizId={quizId}
        quizTitle={quiz?.title || 'Quiz'}
        defaultSubjectCode={quiz?.subjectCode || undefined}
        existingQuestionsCount={questions.length}
        existingBankQuestionIds={existingBankIds}
        onQuestionsAdded={() => {
          refetch();
          setSuccessMsg('Questions successfully added to quiz.');
        }}
      />
    </>
  );
}
