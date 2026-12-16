import { useState, useEffect, useMemo } from 'react';
import {
  useListBankSubjectsQuery,
  useCreateBankQuestionMutation,
  useUpdateBankQuestionMutation,
} from '../../api/apiSlice';
import { Label } from '../ui/label';
import { Alert, AlertDescription } from '../ui/alert';
import {
  X,
  AlertCircle,
  BookOpen,
  Lock,
  Globe,
} from 'lucide-react';
import {
  BankDifficulty,
  type BankQuestionDetail,
  type CatalogSubjectItem,
} from '@xconnect/contracts';
import {
  UnifiedQuestionEditor,
  type UnifiedQuestionData,
} from './UnifiedQuestionEditor';

export interface BankQuestionModalProps {
  isOpen: boolean;
  onClose: () => void;
  questionToEdit?: BankQuestionDetail | null;
  defaultSubjectCode?: string;
  defaultUnit?: number;
  onQuestionCreated?: (question: BankQuestionDetail) => void;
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
  const [difficulty, setDifficulty] = useState<BankDifficulty>(
    BankDifficulty.MEDIUM,
  );
  const [isPrivate, setIsPrivate] = useState<boolean>(false);

  const [questionData, setQuestionData] = useState<UnifiedQuestionData>({
    text: '',
    imageUrl: null,
    options: [
      { id: '1', text: '', imageUrl: null, isCorrect: true },
      { id: '2', text: '', imageUrl: null, isCorrect: false },
      { id: '3', text: '', imageUrl: null, isCorrect: false },
      { id: '4', text: '', imageUrl: null, isCorrect: false },
    ],
  });

  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Sync state on open or edit
  useEffect(() => {
    if (isOpen) {
      if (questionToEdit) {
        setSubjectCode(questionToEdit.subjectCode);
        setUnit(questionToEdit.unit || 1);
        setDifficulty(questionToEdit.difficulty || BankDifficulty.MEDIUM);
        setIsPrivate(Boolean(questionToEdit.isPrivate));
        setQuestionData({
          text: questionToEdit.text,
          imageUrl: (questionToEdit as any).imageUrl || null,
          options:
            questionToEdit.options && questionToEdit.options.length >= 2
              ? questionToEdit.options.map((opt, i) => ({
                  id: opt.id || String(i + 1),
                  text: opt.text,
                  imageUrl: (opt as any).imageUrl || null,
                  isCorrect: opt.isCorrect,
                }))
              : [
                  { id: '1', text: '', imageUrl: null, isCorrect: true },
                  { id: '2', text: '', imageUrl: null, isCorrect: false },
                  { id: '3', text: '', imageUrl: null, isCorrect: false },
                  { id: '4', text: '', imageUrl: null, isCorrect: false },
                ],
        });
      } else {
        setSubjectCode(
          defaultSubjectCode || (subjects.length > 0 ? subjects[0].code : ''),
        );
        setUnit(defaultUnit || 1);
        setDifficulty(BankDifficulty.MEDIUM);
        setIsPrivate(false);
        setQuestionData({
          text: '',
          imageUrl: null,
          options: [
            { id: '1', text: '', imageUrl: null, isCorrect: true },
            { id: '2', text: '', imageUrl: null, isCorrect: false },
            { id: '3', text: '', imageUrl: null, isCorrect: false },
            { id: '4', text: '', imageUrl: null, isCorrect: false },
          ],
        });
      }
      setErrorMsg(null);
    }
  }, [isOpen, questionToEdit, defaultSubjectCode, defaultUnit, subjects]);

  if (!isOpen) return null;

  // Save handler
  const handleSave = async () => {
    setErrorMsg(null);

    if (!subjectCode.trim()) {
      setErrorMsg('Please select a subject.');
      return;
    }
    if (!questionData.text.trim()) {
      setErrorMsg('Question text is required.');
      return;
    }
    if (questionData.options.length < 2) {
      setErrorMsg('At least 2 options are required.');
      return;
    }
    if (questionData.options.some((o) => !o.text.trim() && !o.imageUrl)) {
      setErrorMsg('All options must have either text or an attached image.');
      return;
    }
    const correctCount = questionData.options.filter((o) => o.isCorrect).length;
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
          difficulty,
          isPrivate,
          text: questionData.text.trim(),
          imageUrl: questionData.imageUrl || null,
          options: questionData.options.map((o) => ({
            text: o.text.trim(),
            imageUrl: o.imageUrl || null,
            isCorrect: o.isCorrect,
          })),
        }).unwrap();
        onClose();
        if (onQuestionCreated) onQuestionCreated(updated);
      } else {
        const created = await createBankQuestion({
          subjectCode,
          unit,
          difficulty,
          isPrivate,
          text: questionData.text.trim(),
          imageUrl: questionData.imageUrl || null,
          options: questionData.options.map((o) => ({
            text: o.text.trim(),
            imageUrl: o.imageUrl || null,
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
                {questionToEdit ? 'Edit Bank Question' : 'Add Question to Bank'}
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
        <div className="p-5 space-y-4 overflow-y-auto">
          {errorMsg && (
            <Alert variant="destructive" className="animate-in fade-in">
              <AlertCircle className="w-4 h-4" />
              <AlertDescription className="text-xs font-medium">
                {errorMsg}
              </AlertDescription>
            </Alert>
          )}

          {/* Unified Question Editor with Subject, Unit & Visibility in extraHeader */}
          <UnifiedQuestionEditor
            value={questionData}
            onChange={setQuestionData}
            onSave={handleSave}
            onCancel={onClose}
            isSaving={isSaving}
            saveLabel={
              questionToEdit ? 'Update Bank Question' : 'Save to Question Bank'
            }
            extraHeader={
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pb-3 border-b border-border/60">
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
                        {sub.code} — {sub.name}{' '}
                        {sub.taughtByMe ? '★ (Taught by me)' : ''}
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

                {/* Difficulty Dropdown */}
                <div className="space-y-1.5">
                  <Label htmlFor="bank-difficulty-select" className="text-xs font-semibold">
                    Difficulty *
                  </Label>
                  <select
                    id="bank-difficulty-select"
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value as BankDifficulty)}
                    disabled={isSaving}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value={BankDifficulty.EASY}>Easy</option>
                    <option value={BankDifficulty.MEDIUM}>Medium</option>
                    <option value={BankDifficulty.HARD}>Hard</option>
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
                          <span className="font-medium text-foreground">Private</span>
                        </>
                      ) : (
                        <>
                          <Globe className="w-3.5 h-3.5 text-primary" />
                          <span className="font-medium text-foreground">Shared</span>
                        </>
                      )}
                    </div>
                  </label>
                </div>
              </div>
            }
          />
        </div>
      </div>
    </div>
  );
}
