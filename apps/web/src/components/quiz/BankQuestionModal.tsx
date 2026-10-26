import { useState, useEffect, useMemo } from 'react';
import {
  useListBankSubjectsQuery,
  useCreateBankQuestionMutation,
  useUpdateBankQuestionMutation,
} from '../../api/apiSlice';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Alert, AlertDescription } from '../ui/alert';
import { MathToolbar } from '../math/MathToolbar';
import { VisualFormulaModal } from '../math/VisualFormulaModal';
import { MathText, findLatexErrors } from '@xconnect/ui';
import {
  X,
  Plus,
  Trash2,
  CheckCircle2,
  Circle,
  AlertCircle,
  Loader2,
  Save,
  BookOpen,
  Lock,
  Globe,
} from 'lucide-react';
import type { BankQuestionDetail, CatalogSubjectItem } from '@xconnect/contracts';

export interface BankQuestionModalProps {
  isOpen: boolean;
  onClose: () => void;
  questionToEdit?: BankQuestionDetail | null;
  defaultSubjectCode?: string;
  defaultUnit?: number;
  onQuestionCreated?: (question: BankQuestionDetail) => void;
}

interface OptionDraft {
  id: string;
  text: string;
  isCorrect: boolean;
}

export function BankQuestionModal({
  isOpen,
  onClose,
  questionToEdit,
  defaultSubjectCode,
  defaultUnit = 1,
  onQuestionCreated,
}: BankQuestionModalProps) {
  const { data: rawSubjects, isLoading: isLoadingSubjects } =
    useListBankSubjectsQuery(undefined, { skip: !isOpen });
  const subjects = useMemo<CatalogSubjectItem[]>(
    () =>
      Array.isArray(rawSubjects)
        ? rawSubjects
        : (rawSubjects as any)?.items || [],
    [rawSubjects],
  );

  const [createBankQuestion, { isLoading: isCreating }] =
    useCreateBankQuestionMutation();
  const [updateBankQuestion, { isLoading: isUpdating }] =
    useUpdateBankQuestionMutation();

  const [subjectCode, setSubjectCode] = useState<string>('');
  const [unit, setUnit] = useState<number>(defaultUnit);
  const [isPrivate, setIsPrivate] = useState<boolean>(false);
  const [questionText, setQuestionText] = useState<string>('');
  const [options, setOptions] = useState<OptionDraft[]>([
    { id: '1', text: '', isCorrect: true },
    { id: '2', text: '', isCorrect: false },
    { id: '3', text: '', isCorrect: false },
    { id: '4', text: '', isCorrect: false },
  ]);

  // Visual Editor State
  const [isVisualEditorOpen, setIsVisualEditorOpen] = useState(false);
  const [activeTargetField, setActiveTargetField] = useState<
    'question' | string
  >('question');

  // Error & Status
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Sync state on open or edit
  useEffect(() => {
    if (isOpen) {
      if (questionToEdit) {
        setSubjectCode(questionToEdit.subjectCode);
        setUnit(questionToEdit.unit || 1);
        setIsPrivate(Boolean(questionToEdit.isPrivate));
        setQuestionText(questionToEdit.text);
        if (questionToEdit.options && questionToEdit.options.length >= 2) {
          setOptions(
            questionToEdit.options.map((opt, i) => ({
              id: opt.id || String(i + 1),
              text: opt.text,
              isCorrect: opt.isCorrect,
            })),
          );
        }
      } else {
        setSubjectCode(
          defaultSubjectCode || (subjects.length > 0 ? subjects[0].code : ''),
        );
        setUnit(defaultUnit || 1);
        setIsPrivate(false);
        setQuestionText('');
        setOptions([
          { id: '1', text: '', isCorrect: true },
          { id: '2', text: '', isCorrect: false },
          { id: '3', text: '', isCorrect: false },
          { id: '4', text: '', isCorrect: false },
        ]);
      }
      setErrorMsg(null);
    }
  }, [isOpen, questionToEdit, defaultSubjectCode, defaultUnit, subjects]);

  if (!isOpen) return null;

  // Insert LaTeX snippet into target field
  const handleInsertSnippet = (
    snippet: string,
    target: 'question' | string,
  ) => {
    if (target === 'question') {
      setQuestionText((prev) => (prev ? `${prev} ${snippet}` : snippet));
    } else {
      setOptions((prev) =>
        prev.map((opt) =>
          opt.id === target
            ? { ...opt, text: opt.text ? `${opt.text} ${snippet}` : snippet }
            : opt,
        ),
      );
    }
  };

  // Option handlers
  const handleAddOption = () => {
    if (options.length >= 6) {
      setErrorMsg('A question can have a maximum of 6 options.');
      return;
    }
    setOptions([
      ...options,
      { id: String(Date.now()), text: '', isCorrect: false },
    ]);
  };

  const handleRemoveOption = (id: string) => {
    if (options.length <= 2) {
      setErrorMsg('A question must have at least 2 options.');
      return;
    }
    const filtered = options.filter((o) => o.id !== id);
    // If we removed the correct one, make the first one correct
    if (!filtered.some((o) => o.isCorrect) && filtered.length > 0) {
      filtered[0].isCorrect = true;
    }
    setOptions(filtered);
  };

  const handleSetCorrect = (id: string) => {
    setOptions(
      options.map((opt) => ({
        ...opt,
        isCorrect: opt.id === id,
      })),
    );
  };

  // Formula validation check
  const questionErrors = findLatexErrors(questionText);
  const optionErrors = options.flatMap((o) =>
    findLatexErrors(o.text).map((err) => ({
      ...err,
      optionId: o.id,
    })),
  );
  const hasFormulaErrors =
    questionErrors.length > 0 || optionErrors.length > 0;

  // Save handler
  const handleSave = async () => {
    setErrorMsg(null);

    if (!subjectCode.trim()) {
      setErrorMsg('Please select a subject.');
      return;
    }
    if (!questionText.trim()) {
      setErrorMsg('Question text is required.');
      return;
    }
    if (hasFormulaErrors) {
      setErrorMsg(
        'Please fix the invalid LaTeX math formulas before saving.',
      );
      return;
    }
    if (options.length < 2) {
      setErrorMsg('At least 2 options are required.');
      return;
    }
    if (options.some((o) => !o.text.trim())) {
      setErrorMsg('All options must have text.');
      return;
    }
    const correctCount = options.filter((o) => o.isCorrect).length;
    if (correctCount !== 1) {
      setErrorMsg('Exactly one option must be marked as correct.');
      return;
    }

    try {
      if (questionToEdit) {
        const updated = await updateBankQuestion({
          id: questionToEdit.id,
          subjectCode,
          unit,
          isPrivate,
          text: questionText.trim(),
          options: options.map((o) => ({
            text: o.text.trim(),
            isCorrect: o.isCorrect,
          })),
        }).unwrap();
        onClose();
        if (onQuestionCreated) onQuestionCreated(updated);
      } else {
        const created = await createBankQuestion({
          subjectCode,
          unit,
          isPrivate,
          text: questionText.trim(),
          options: options.map((o) => ({
            text: o.text.trim(),
            isCorrect: o.isCorrect,
          })),
        }).unwrap();
        onClose();
        if (onQuestionCreated) onQuestionCreated(created);
      }
    } catch (err: any) {
      const msg =
        err?.data?.message ||
        err?.message ||
        'Failed to save question to question bank.';
      setErrorMsg(msg);
    }
  };

  const isSaving = isCreating || isUpdating;

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
        <div className="relative w-full max-w-3xl rounded-2xl bg-card border border-border shadow-2xl flex flex-col max-h-[92vh] overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-border px-5 py-4 bg-muted/20 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-primary/10 text-primary">
                <BookOpen className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-bold text-foreground">
                  {questionToEdit
                    ? 'Edit Bank Question'
                    : 'Add Question to Bank'}
                </h2>
                <p className="text-xs text-muted-foreground">
                  Questions are saved to the centralized academic question bank.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Scrollable Form Body */}
          <div className="p-5 space-y-5 overflow-y-auto">
            {errorMsg && (
              <Alert variant="destructive" className="animate-in fade-in">
                <AlertCircle className="w-4 h-4" />
                <AlertDescription className="text-xs font-medium">
                  {errorMsg}
                </AlertDescription>
              </Alert>
            )}

            {/* Subject, Unit & Visibility Row */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Subject Select */}
              <div className="space-y-1.5">
                <Label htmlFor="bank-subject-select" className="text-xs font-semibold">
                  Subject *
                </Label>
                <select
                  id="bank-subject-select"
                  value={subjectCode}
                  onChange={(e) => setSubjectCode(e.target.value)}
                  disabled={isLoadingSubjects || isSaving}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="" disabled>
                    Select Subject...
                  </option>
                  {(subjects ?? []).map((sub) => (
                    <option key={sub.id} value={sub.code}>
                      {sub.code} — {sub.name} {sub.taughtByMe ? '★ (Taught by me)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Unit Dropdown */}
              <div className="space-y-1.5">
                <Label htmlFor="bank-unit-select" className="text-xs font-semibold">
                  Unit (1 to 5) *
                </Label>
                <select
                  id="bank-unit-select"
                  value={unit}
                  onChange={(e) => setUnit(parseInt(e.target.value, 10))}
                  disabled={isSaving}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {[1, 2, 3, 4, 5].map((u) => (
                    <option key={u} value={u}>
                      Unit {u}
                    </option>
                  ))}
                </select>
              </div>

              {/* Visibility Setting */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Visibility</Label>
                <label className="flex items-center gap-2 p-2 rounded-md border border-input bg-background cursor-pointer hover:bg-muted/30 transition-colors">
                  <input
                    type="checkbox"
                    checked={isPrivate}
                    onChange={(e) => setIsPrivate(e.target.checked)}
                    disabled={isSaving}
                    className="accent-primary h-4 w-4 rounded"
                  />
                  <div className="flex items-center gap-1.5 text-xs">
                    {isPrivate ? (
                      <>
                        <Lock className="w-3.5 h-3.5 text-amber-500" />
                        <span className="font-semibold text-foreground">Private</span>
                        <span className="text-[10px] text-muted-foreground">(Only me)</span>
                      </>
                    ) : (
                      <>
                        <Globe className="w-3.5 h-3.5 text-emerald-500" />
                        <span className="font-semibold text-foreground">Public</span>
                        <span className="text-[10px] text-muted-foreground">(All teachers)</span>
                      </>
                    )}
                  </div>
                </label>
              </div>
            </div>

            {/* Question Text Field with Math Toolbar */}
            <div className="space-y-2 border border-border/70 rounded-xl p-3.5 bg-card">
              <div className="flex items-center justify-between">
                <Label htmlFor="bank-question-text" className="text-xs font-semibold text-foreground">
                  Question Text (Markdown & LaTeX supported) *
                </Label>
                <span className="text-[10px] text-muted-foreground font-mono">
                  {questionText.length}/5000
                </span>
              </div>

              <MathToolbar
                onInsert={(snippet) => handleInsertSnippet(snippet, 'question')}
                onOpenVisualEditor={() => {
                  setActiveTargetField('question');
                  setIsVisualEditorOpen(true);
                }}
                disabled={isSaving}
              />

              <textarea
                id="bank-question-text"
                rows={4}
                value={questionText}
                onChange={(e) => setQuestionText(e.target.value)}
                placeholder="Type your question statement. Use $...$ for inline math, $$...$$ for block math, or \ce{...} for chemistry equations..."
                disabled={isSaving}
                className="w-full rounded-md border border-input bg-background p-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring leading-relaxed"
              />

              {/* Live Preview */}
              {questionText.trim() && (
                <div className="pt-2 border-t border-border/50">
                  <div className="text-[11px] font-semibold text-muted-foreground flex items-center justify-between pb-1">
                    <span>Live Render Preview:</span>
                    {questionErrors.length > 0 && (
                      <span className="text-destructive font-mono text-[10px]">
                        Formula error detected!
                      </span>
                    )}
                  </div>
                  <div className="rounded-lg bg-muted/30 border border-border/60 p-3">
                    <MathText
                      content={questionText}
                      className="text-sm font-medium text-foreground"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Options Section */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <Label className="text-xs font-semibold text-foreground">
                    Answer Options (2 to 6 options) *
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    Select the radio button next to the single correct option.
                  </p>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAddOption}
                  disabled={options.length >= 6 || isSaving}
                  className="h-7 text-xs gap-1 border-dashed"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Option</span>
                </Button>
              </div>

              <div className="space-y-2.5">
                {options.map((opt, idx) => (
                  <div
                    key={opt.id}
                    className={`rounded-xl border p-3 transition-all space-y-2 ${
                      opt.isCorrect
                        ? 'border-emerald-500/50 bg-emerald-500/5 ring-1 ring-emerald-500/30'
                        : 'border-border bg-card'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      {/* Radio for isCorrect */}
                      <button
                        type="button"
                        onClick={() => handleSetCorrect(opt.id)}
                        disabled={isSaving}
                        title={opt.isCorrect ? 'Correct option' : 'Mark as correct'}
                        className={`p-1 rounded-full transition-colors ${
                          opt.isCorrect
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {opt.isCorrect ? (
                          <CheckCircle2 className="w-5 h-5 fill-emerald-500/20" />
                        ) : (
                          <Circle className="w-5 h-5" />
                        )}
                      </button>

                      <span className="text-xs font-mono font-bold w-5 text-muted-foreground">
                        {String.fromCharCode(65 + idx)}.
                      </span>

                      <Input
                        value={opt.text}
                        onChange={(e) =>
                          setOptions(
                            options.map((o) =>
                              o.id === opt.id ? { ...o, text: e.target.value } : o,
                            ),
                          )
                        }
                        placeholder={`Option ${String.fromCharCode(65 + idx)} text or formula...`}
                        disabled={isSaving}
                        className="text-xs h-8 flex-1"
                      />

                      {options.length > 2 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveOption(opt.id)}
                          disabled={isSaving}
                          title="Remove option"
                          className="p-1 rounded text-muted-foreground hover:text-destructive transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    {/* Option preview if math formula is present */}
                    {opt.text.includes('$') && (
                      <div className="pl-12 pr-2 text-xs">
                        <div className="rounded bg-muted/40 p-1.5 border border-border/40">
                          <MathText content={opt.text} />
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between border-t border-border px-5 py-3.5 bg-muted/10 shrink-0">
            <div className="text-xs text-muted-foreground">
              {hasFormulaErrors ? (
                <span className="text-destructive font-medium flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5" /> Please resolve formula errors
                </span>
              ) : (
                <span className="text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Ready to save
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={onClose}
                disabled={isSaving}
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={handleSave}
                disabled={isSaving || hasFormulaErrors}
                className="gap-1.5 font-semibold"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>{questionToEdit ? 'Save Changes' : 'Save Question'}</span>
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Visual Formula Modal */}
      <VisualFormulaModal
        isOpen={isVisualEditorOpen}
        onClose={() => setIsVisualEditorOpen(false)}
        onInsert={(snippet) => handleInsertSnippet(snippet, activeTargetField)}
      />
    </>
  );
}
