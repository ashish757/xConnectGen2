import * as React from 'react';
import {
  useGetStudentQuizQuery,
  useSubmitStudentQuizMutation,
  useSaveStudentAnswerMutation,
} from '../../api/apiSlice';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Alert, AlertDescription } from '../ui/alert';
import { MathText } from '@xconnect/ui';
import {
  X,
  Clock,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ChevronLeft,
  ChevronRight,
  Send,
  Award,
  Sparkles,
} from 'lucide-react';
import type { StudentQuizResult } from '@xconnect/contracts';

interface StudentQuizTakingModalProps {
  isOpen: boolean;
  onClose: () => void;
  quizId: string;
}

export function StudentQuizTakingModal({
  isOpen,
  onClose,
  quizId,
}: StudentQuizTakingModalProps) {
  const { data: quizDetail, isLoading: isLoadingQuiz } =
    useGetStudentQuizQuery(quizId, {
      skip: !isOpen || !quizId,
      pollingInterval: 0,
    });

  const [submitQuiz, { isLoading: isSubmitting }] =
    useSubmitStudentQuizMutation();
  const [saveAnswer] = useSaveStudentAnswerMutation();

  const [currentIndex, setCurrentIndex] = React.useState(0);
  const [selectedAnswers, setSelectedAnswers] = React.useState<
    Record<string, string>
  >({});
  const [showConfirmSubmit, setShowConfirmSubmit] = React.useState(false);
  const [submissionResult, setSubmissionResult] =
    React.useState<StudentQuizResult | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [saveStatus, setSaveStatus] = React.useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  // Time remaining in seconds
  const [remainingSeconds, setRemainingSeconds] = React.useState<number | null>(
    null,
  );

  // Populate answers if resuming an attempt
  React.useEffect(() => {
    if (quizDetail && isOpen) {
      if (quizDetail.attempt?.responses) {
        const initialAnswers: Record<string, string> = {};
        for (const resp of quizDetail.attempt.responses) {
          if (resp.selectedOptionId) {
            initialAnswers[resp.questionId] = resp.selectedOptionId;
          }
        }
        setSelectedAnswers(initialAnswers);
      }

      // Calculate remaining seconds
      const startTime = new Date(quizDetail.startsAt).getTime();
      const endTime = startTime + quizDetail.durationMinutes * 60 * 1000;
      const secondsLeft = Math.max(0, Math.floor((endTime - Date.now()) / 1000));
      setRemainingSeconds(secondsLeft);
    }
  }, [quizDetail, isOpen]);

  // Countdown timer
  React.useEffect(() => {
    if (remainingSeconds === null || remainingSeconds <= 0 || submissionResult) {
      return;
    }

    const interval = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev === null || prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [remainingSeconds, submissionResult]);

  if (!isOpen) return null;

  const questions = quizDetail?.questions || [];
  const currentQuestion = questions[currentIndex];
  const totalQuestions = questions.length;

  const answeredCount = Object.keys(selectedAnswers).length;
  const unansweredCount = totalQuestions - answeredCount;

  const handleSelectOption = (questionId: string, optionId: string) => {
    if (submissionResult) return;
    setSelectedAnswers((prev) => ({
      ...prev,
      [questionId]: optionId,
    }));
    setSaveStatus('saving');
    saveAnswer({
      quizId,
      questionId,
      selectedOptionId: optionId,
    })
      .unwrap()
      .then(() => {
        setSaveStatus('saved');
      })
      .catch(() => {
        setSaveStatus('error');
      });
  };

  const handleConfirmSubmit = async () => {
    setErrorMsg(null);
    try {
      const answersPayload = Object.entries(selectedAnswers).map(
        ([questionId, selectedOptionId]) => ({
          questionId,
          selectedOptionId,
        }),
      );

      const result = await submitQuiz({
        id: quizId,
        answers: answersPayload,
      }).unwrap();

      setSubmissionResult(result);
      setShowConfirmSubmit(false);
    } catch (err: any) {
      const msg =
        err?.data?.message ||
        err?.message ||
        'Failed to submit quiz. Please check your network and try again.';
      setErrorMsg(msg);
      setShowConfirmSubmit(false);
    }
  };

  const formatTime = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const s = secs % 60;
    return `${mins}:${s < 10 ? '0' : ''}${s}`;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-background/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-4xl bg-card border rounded-3xl shadow-2xl flex flex-col h-[94vh] overflow-hidden">
        {/* Top Header */}
        <header className="px-6 py-4 border-b shrink-0 bg-muted/20 flex items-center justify-between">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold tracking-tight text-foreground line-clamp-1">
                {quizDetail?.title || 'Loading Quiz...'}
              </h2>
              <Badge variant="outline" className="font-mono text-xs">
                {quizDetail?.batchCode}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Question {totalQuestions > 0 ? currentIndex + 1 : 0} of{' '}
              {totalQuestions} • {answeredCount} answered
            </p>
          </div>

          <div className="flex items-center gap-3">
            {/* Auto-save Status Indicator */}
            {saveStatus === 'saving' && (
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-muted text-muted-foreground animate-pulse">
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>Saving...</span>
              </div>
            )}
            {saveStatus === 'saved' && (
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-3 h-3" />
                <span>Saved</span>
              </div>
            )}
            {saveStatus === 'error' && (
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-destructive/10 text-destructive">
                <AlertCircle className="w-3 h-3" />
                <span>Offline</span>
              </div>
            )}

            {/* Timer */}
            {remainingSeconds !== null && !submissionResult && (
              <div
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full font-mono text-xs font-semibold border ${
                  remainingSeconds < 300
                    ? 'border-destructive/40 bg-destructive/10 text-destructive animate-pulse'
                    : 'border-border bg-background text-foreground'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>{formatTime(remainingSeconds)}</span>
              </div>
            )}

            {!submissionResult && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setShowConfirmSubmit(true)}
                className="gap-1.5 text-xs text-emerald-600 border-emerald-500/30 hover:bg-emerald-500/10"
              >
                <Send className="w-3 h-3" />
                <span>Submit Quiz</span>
              </Button>
            )}

            {submissionResult && (
              <button
                onClick={onClose}
                className="rounded-full p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        </header>

        {/* Global Error Banner */}
        {errorMsg && (
          <div className="px-6 pt-3">
            <Alert variant="destructive" className="py-2.5">
              <AlertCircle className="w-4 h-4" />
              <AlertDescription className="text-xs font-medium">
                {errorMsg}
              </AlertDescription>
            </Alert>
          </div>
        )}

        {/* Main Quiz Area or Submission Result */}
        {isLoadingQuiz ? (
          <div className="flex-1 flex items-center justify-center text-muted-foreground gap-3">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
            <span className="text-sm">Preparing quiz session...</span>
          </div>
        ) : submissionResult ? (
          /* Submission Result Screen */
          <div className="flex-1 overflow-y-auto p-8 flex flex-col items-center justify-center text-center space-y-6">
            <div className="w-20 h-20 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shadow-inner animate-in zoom-in-75 duration-300">
              <Award className="w-10 h-10" />
            </div>

            <div className="space-y-2 max-w-sm">
              <h3 className="text-2xl font-extrabold tracking-tight text-foreground flex items-center justify-center gap-2">
                Quiz Submitted! <Sparkles className="w-5 h-5 text-amber-500" />
              </h3>
              <p className="text-xs text-muted-foreground">
                Your responses have been recorded and graded automatically by the evaluation engine.
              </p>
            </div>

            <div className="p-6 rounded-2xl border bg-muted/30 w-full max-w-sm space-y-3">
              <div className="text-xs uppercase font-semibold text-muted-foreground tracking-wider">
                Evaluation Result
              </div>
              <div className="text-4xl font-extrabold text-foreground">
                {submissionResult.score}{' '}
                <span className="text-xl font-normal text-muted-foreground">
                  / {submissionResult.totalQuestions}
                </span>
              </div>
              <Badge
                variant="secondary"
                className={`text-xs font-semibold px-3 py-1 ${
                  submissionResult.percentage >= 70
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30'
                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30'
                }`}
              >
                Score: {submissionResult.percentage}%
              </Badge>
            </div>

            <Button onClick={onClose} className="min-w-36 font-semibold">
              Return to Dashboard
            </Button>
          </div>
        ) : totalQuestions === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-muted-foreground">
            <AlertCircle className="w-10 h-10 mb-2 opacity-50" />
            <p className="text-sm font-semibold">No questions available</p>
            <p className="text-xs mt-1">This quiz does not have active questions yet.</p>
          </div>
        ) : (
          /* Active Question Taking View */
          <div className="flex-1 flex flex-col overflow-hidden">
            {/* Question Bubbles Selector */}
            <div className="px-6 py-3 border-b bg-muted/10 overflow-x-auto shrink-0 flex items-center gap-2">
              {questions.map((q, idx) => {
                const isAnswered = Boolean(selectedAnswers[q.id]);
                const isCurrent = idx === currentIndex;

                return (
                  <button
                    key={q.id}
                    onClick={() => setCurrentIndex(idx)}
                    className={`w-8 h-8 rounded-full text-xs font-semibold shrink-0 transition-all flex items-center justify-center ${
                      isCurrent
                        ? 'ring-2 ring-primary ring-offset-2 bg-primary text-primary-foreground font-bold shadow-sm'
                        : isAnswered
                          ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-500/40'
                          : 'bg-muted/50 text-muted-foreground border hover:bg-muted'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>

            {/* Current Question Body */}
            <div className="flex-1 overflow-y-auto p-6 sm:p-8 space-y-6">
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-md bg-primary/10 text-primary text-xs font-bold">
                    Question {currentIndex + 1}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Single correct answer
                  </span>
                </div>

                <div className="text-lg font-semibold text-foreground leading-relaxed">
                  <MathText content={currentQuestion?.text} />
                </div>

                {currentQuestion?.imageUrl && (
                  <div className="pt-2">
                    <img
                      src={currentQuestion.imageUrl}
                      alt="Question illustration"
                      className="max-h-64 rounded-xl border border-border object-contain bg-card/60 p-1"
                    />
                  </div>
                )}
              </div>

              {/* Options */}
              <div className="space-y-3 pt-2">
                {currentQuestion?.options.map((opt, optIdx) => {
                  const isSelected =
                    selectedAnswers[currentQuestion.id] === opt.id;

                  return (
                    <div
                      key={opt.id}
                      onClick={() =>
                        handleSelectOption(currentQuestion.id, opt.id)
                      }
                      className={`cursor-pointer rounded-2xl border p-4 flex items-center gap-3 transition-all ${
                        isSelected
                          ? 'border-primary bg-primary/5 dark:bg-primary/10 shadow-sm ring-1 ring-primary'
                          : 'border-border bg-card hover:border-primary/40 hover:bg-muted/20'
                      }`}
                    >
                      <div
                        className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                          isSelected
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-muted-foreground/40 text-muted-foreground'
                        }`}
                      >
                        {isSelected ? (
                          <CheckCircle2 className="w-4 h-4" />
                        ) : (
                          <span className="text-[11px] font-mono font-bold">
                            {String.fromCharCode(65 + optIdx)}
                          </span>
                        )}
                      </div>

                      <div className="text-sm font-medium text-foreground flex-1 flex flex-col gap-1.5">
                        <MathText content={opt.text} />
                        {opt.imageUrl && (
                          <img
                            src={opt.imageUrl}
                            alt={`Option ${String.fromCharCode(65 + optIdx)} illustration`}
                            className="h-16 w-16 rounded-md border border-border object-cover"
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Bottom Controls */}
            <footer className="px-6 py-4 border-t shrink-0 bg-muted/20 flex items-center justify-between">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentIndex((prev) => Math.max(0, prev - 1))}
                disabled={currentIndex === 0}
                className="gap-1 text-xs"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </Button>

              <div className="flex items-center gap-2">
                {currentIndex < totalQuestions - 1 ? (
                  <Button
                    size="sm"
                    onClick={() =>
                      setCurrentIndex((prev) =>
                        Math.min(totalQuestions - 1, prev + 1),
                      )
                    }
                    className="gap-1 text-xs"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    onClick={() => setShowConfirmSubmit(true)}
                    className="gap-1 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                  >
                    <Send className="w-3.5 h-3.5 mr-1" />
                    <span>Review & Submit</span>
                  </Button>
                )}
              </div>
            </footer>
          </div>
        )}

        {/* Submit Confirmation Dialog */}
        {showConfirmSubmit && (
          <div className="absolute inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm animate-in fade-in duration-150">
            <div className="bg-card border rounded-2xl shadow-2xl p-6 w-full max-w-sm space-y-4 text-center">
              <div className="w-12 h-12 rounded-full bg-emerald-500/10 text-emerald-600 mx-auto flex items-center justify-center">
                <Send className="w-6 h-6" />
              </div>

              <div>
                <h4 className="text-lg font-bold text-foreground">
                  Ready to Submit?
                </h4>
                <p className="text-xs text-muted-foreground mt-1">
                  Once submitted, you cannot change your answers.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs py-2 border-y">
                <div className="p-2 rounded-lg bg-muted/30">
                  <div className="font-bold text-emerald-600 dark:text-emerald-400 text-base">
                    {answeredCount}
                  </div>
                  <div className="text-muted-foreground text-[11px]">
                    Answered
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-muted/30">
                  <div className="font-bold text-amber-600 dark:text-amber-400 text-base">
                    {unansweredCount}
                  </div>
                  <div className="text-muted-foreground text-[11px]">
                    Unanswered
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-center gap-2 pt-1">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowConfirmSubmit(false)}
                  disabled={isSubmitting}
                  className="flex-1 text-xs"
                >
                  Continue Test
                </Button>
                <Button
                  size="sm"
                  onClick={handleConfirmSubmit}
                  disabled={isSubmitting}
                  className="flex-1 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                      Submitting...
                    </>
                  ) : (
                    'Confirm Submit'
                  )}
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
