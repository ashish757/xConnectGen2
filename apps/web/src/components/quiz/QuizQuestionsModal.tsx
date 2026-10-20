import * as React from 'react';
import {
  useGetQuizQuery,
  useReplaceQuestionsMutation,
} from '../../api/apiSlice';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Alert, AlertDescription } from '../ui/alert';
import { Badge } from '../ui/badge';
import {
  X,
  Plus,
  Trash2,
  CheckCircle2,
  Circle,
  HelpCircle,
  AlertCircle,
  Loader2,
  Save,
} from 'lucide-react';

interface QuestionDraft {
  id: string; // client-side key
  text: string;
  options: Array<{
    id: string; // client-side key
    text: string;
    isCorrect: boolean;
  }>;
}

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
  const { data: quiz, isLoading: isLoadingQuiz } = useGetQuizQuery(quizId, {
    skip: !isOpen || !quizId,
  });
  const [replaceQuestions, { isLoading: isSaving }] =
    useReplaceQuestionsMutation();

  const [questions, setQuestions] = React.useState<QuestionDraft[]>([]);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [successMsg, setSuccessMsg] = React.useState<string | null>(null);

  // Sync questions from quiz detail when loaded
  React.useEffect(() => {
    if (quiz && isOpen) {
      if (quiz.questions && quiz.questions.length > 0) {
        setQuestions(
          quiz.questions.map((q, qIdx) => ({
            id: q.id || `q-${qIdx}`,
            text: q.text,
            options: q.options.map((o, oIdx) => ({
              id: o.id || `opt-${qIdx}-${oIdx}`,
              text: o.text,
              isCorrect: o.isCorrect,
            })),
          })),
        );
      } else {
        // Initialize with 1 empty question with 2 options
        setQuestions([
          {
            id: `q-init-1`,
            text: '',
            options: [
              { id: `opt-1-1`, text: '', isCorrect: true },
              { id: `opt-1-2`, text: '', isCorrect: false },
            ],
          },
        ]);
      }
      setErrorMsg(null);
      setSuccessMsg(null);
    }
  }, [quiz, isOpen]);

  if (!isOpen) return null;

  const handleAddQuestion = () => {
    if (questions.length >= 100) {
      setErrorMsg('A quiz can contain a maximum of 100 questions.');
      return;
    }
    const newId = `q-${Date.now()}`;
    setQuestions([
      ...questions,
      {
        id: newId,
        text: '',
        options: [
          { id: `${newId}-1`, text: '', isCorrect: true },
          { id: `${newId}-2`, text: '', isCorrect: false },
        ],
      },
    ]);
  };

  const handleRemoveQuestion = (index: number) => {
    if (questions.length <= 1) {
      setErrorMsg('Quiz must have at least one question.');
      return;
    }
    const next = [...questions];
    next.splice(index, 1);
    setQuestions(next);
  };

  const handleQuestionTextChange = (index: number, text: string) => {
    const next = [...questions];
    next[index] = { ...next[index], text };
    setQuestions(next);
  };

  const handleAddOption = (qIndex: number) => {
    const q = questions[qIndex];
    if (q.options.length >= 4) {
      return;
    }
    const next = [...questions];
    next[qIndex] = {
      ...q,
      options: [
        ...q.options,
        { id: `opt-${Date.now()}`, text: '', isCorrect: false },
      ],
    };
    setQuestions(next);
  };

  const handleRemoveOption = (qIndex: number, optIndex: number) => {
    const q = questions[qIndex];
    if (q.options.length <= 2) {
      return;
    }
    const next = [...questions];
    const newOptions = [...q.options];
    const wasCorrect = newOptions[optIndex].isCorrect;
    newOptions.splice(optIndex, 1);

    // If the removed option was the correct one, make the first option correct
    if (wasCorrect && newOptions.length > 0) {
      newOptions[0].isCorrect = true;
    }

    next[qIndex] = { ...q, options: newOptions };
    setQuestions(next);
  };

  const handleOptionTextChange = (
    qIndex: number,
    optIndex: number,
    text: string,
  ) => {
    const next = [...questions];
    const newOptions = [...next[qIndex].options];
    newOptions[optIndex] = { ...newOptions[optIndex], text };
    next[qIndex] = { ...next[qIndex], options: newOptions };
    setQuestions(next);
  };

  const handleSetCorrectOption = (qIndex: number, optIndex: number) => {
    const next = [...questions];
    const newOptions = next[qIndex].options.map((opt, i) => ({
      ...opt,
      isCorrect: i === optIndex,
    }));
    next[qIndex] = { ...next[qIndex], options: newOptions };
    setQuestions(next);
  };

  const validateQuestions = (): string | null => {
    if (questions.length === 0) {
      return 'At least one question is required.';
    }
    if (questions.length > 100) {
      return 'Maximum 100 questions permitted.';
    }

    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      if (!q.text.trim()) {
        return `Question ${i + 1} prompt text is empty.`;
      }
      if (q.options.length < 2 || q.options.length > 4) {
        return `Question ${i + 1} must have between 2 and 4 options.`;
      }
      for (let j = 0; j < q.options.length; j++) {
        if (!q.options[j].text.trim()) {
          return `Question ${i + 1}, Option ${j + 1} text is empty.`;
        }
      }
      const correctCount = q.options.filter((o) => o.isCorrect).length;
      if (correctCount !== 1) {
        return `Question ${i + 1} must have exactly one correct answer selected.`;
      }
    }
    return null;
  };

  const handleSave = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);

    const validationError = validateQuestions();
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }

    try {
      const payload = questions.map((q) => ({
        text: q.text.trim(),
        options: q.options.map((o) => ({
          text: o.text.trim(),
          isCorrect: o.isCorrect,
        })),
      }));

      await replaceQuestions({
        id: quizId,
        questions: payload,
      }).unwrap();

      setSuccessMsg('All questions and options saved successfully!');
      setTimeout(() => {
        onClose();
      }, 900);
    } catch (err: any) {
      const msg =
        err?.data?.message ||
        err?.message ||
        'Failed to save questions. Please review options and try again.';
      setErrorMsg(msg);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-background/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-4xl bg-card border rounded-2xl shadow-2xl flex flex-col h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b shrink-0 bg-muted/20">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold tracking-tight text-foreground">
                Quiz Questions Builder
              </h2>
              <Badge variant="secondary" className="font-mono text-xs">
                {questions.length} / 100 Questions
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              {quiz?.title || 'Loading quiz...'} • Select the radio button to
              mark the single correct answer
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-full p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Alerts */}
        <div className="px-6 pt-3 shrink-0">
          {errorMsg && (
            <Alert variant="destructive" className="py-2.5">
              <AlertCircle className="w-4 h-4" />
              <AlertDescription className="text-xs font-medium">
                {errorMsg}
              </AlertDescription>
            </Alert>
          )}
          {successMsg && (
            <Alert className="py-2.5 border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <AlertDescription className="text-xs font-medium">
                {successMsg}
              </AlertDescription>
            </Alert>
          )}
        </div>

        {/* Scrollable Questions Content */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-6">
          {isLoadingQuiz ? (
            <div className="flex items-center justify-center h-48 text-muted-foreground gap-2">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span className="text-sm">Loading quiz questions...</span>
            </div>
          ) : (
            <>
              {questions.map((q, qIndex) => (
                <div
                  key={q.id}
                  className="rounded-xl border bg-background/50 p-5 space-y-4 shadow-sm hover:border-primary/30 transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="flex items-center justify-center w-7 h-7 rounded-lg bg-primary/10 text-primary font-bold text-xs">
                        Q{qIndex + 1}
                      </span>
                      <Label className="text-sm font-semibold">Question Prompt</Label>
                    </div>
                    {questions.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleRemoveQuestion(qIndex)}
                        className="text-destructive hover:bg-destructive/10 h-8 px-2 text-xs"
                      >
                        <Trash2 className="w-3.5 h-3.5 mr-1" />
                        Remove Question
                      </Button>
                    )}
                  </div>

                  <textarea
                    rows={2}
                    placeholder={`Enter question ${qIndex + 1} text here...`}
                    value={q.text}
                    onChange={(e) =>
                      handleQuestionTextChange(qIndex, e.target.value)
                    }
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground/60 focus:outline-none focus:ring-1 focus:ring-ring"
                  />

                  {/* Options List */}
                  <div className="space-y-2.5 pt-1">
                    <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
                      <span>Options (2 to 4) • Check the radio for correct answer</span>
                      {q.options.length < 4 && (
                        <button
                          type="button"
                          onClick={() => handleAddOption(qIndex)}
                          className="flex items-center gap-1 text-primary hover:underline"
                        >
                          <Plus className="w-3 h-3" />
                          Add Option
                        </button>
                      )}
                    </div>

                    <div className="space-y-2">
                      {q.options.map((opt, optIndex) => (
                        <div
                          key={opt.id}
                          className={`flex items-center gap-2.5 rounded-lg border p-2.5 transition-colors ${
                            opt.isCorrect
                              ? 'border-emerald-500/50 bg-emerald-500/5 dark:bg-emerald-500/10'
                              : 'border-input bg-card'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              handleSetCorrectOption(qIndex, optIndex)
                            }
                            title={
                              opt.isCorrect
                                ? 'Correct Answer'
                                : 'Mark as Correct Answer'
                            }
                            className="shrink-0 text-muted-foreground hover:text-foreground"
                          >
                            {opt.isCorrect ? (
                              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <Circle className="w-5 h-5 text-muted-foreground/50 hover:text-primary" />
                            )}
                          </button>

                          <span className="font-mono text-xs font-medium text-muted-foreground w-4 shrink-0">
                            {String.fromCharCode(65 + optIndex)}.
                          </span>

                          <Input
                            placeholder={`Option ${optIndex + 1} text...`}
                            value={opt.text}
                            onChange={(e) =>
                              handleOptionTextChange(
                                qIndex,
                                optIndex,
                                e.target.value,
                              )
                            }
                            className="h-8 text-xs border-0 bg-transparent focus-visible:ring-0 shadow-none px-0"
                          />

                          {q.options.length > 2 && (
                            <button
                              type="button"
                              onClick={() =>
                                handleRemoveOption(qIndex, optIndex)
                              }
                              className="text-muted-foreground/50 hover:text-destructive p-1 rounded transition-colors"
                              title="Delete option"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ))}

              <Button
                type="button"
                variant="outline"
                onClick={handleAddQuestion}
                disabled={questions.length >= 100}
                className="w-full border-dashed py-5 hover:border-primary/50 text-sm font-medium"
              >
                <Plus className="w-4 h-4 mr-2" />
                Add Another Question ({questions.length}/100)
              </Button>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-3.5 border-t shrink-0 bg-muted/20">
          <div className="text-xs text-muted-foreground flex items-center gap-1.5">
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Each question must have exactly one correct answer</span>
          </div>

          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={isSaving}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleSave}
              disabled={isSaving || isLoadingQuiz}
              className="min-w-32"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5 mr-1.5" />
                  Save Questions
                </>
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
