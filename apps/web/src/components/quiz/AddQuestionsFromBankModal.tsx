import { useState, useMemo } from 'react';
import {
  useListBankQuestionsQuery,
  useListBankSubjectsQuery,
  useAddQuestionsFromBankToQuizMutation,
} from '../../api/apiSlice';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Badge } from '../ui/badge';
import { Alert, AlertDescription } from '../ui/alert';
import { MathText } from '@xconnect/ui';
import { BankQuestionModal } from './BankQuestionModal';
import {
  X,
  Search,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Plus,
  BookOpen,
  Lock,
  Globe,
  ChevronLeft,
  ChevronRight,
  User,
} from 'lucide-react';
import type { BankQuestionDetail, CatalogSubjectItem } from '@xconnect/contracts';

export interface AddQuestionsFromBankModalProps {
  isOpen: boolean;
  onClose: () => void;
  quizId: string;
  quizTitle: string;
  defaultSubjectCode?: string;
  existingQuestionsCount: number;
  existingBankQuestionIds?: string[];
  onQuestionsAdded?: () => void;
}

export function AddQuestionsFromBankModal({
  isOpen,
  onClose,
  quizId,
  quizTitle,
  defaultSubjectCode,
  existingQuestionsCount,
  existingBankQuestionIds = [],
  onQuestionsAdded,
}: AddQuestionsFromBankModalProps) {
  // State for Filters
  const [selectedSubject, setSelectedSubject] = useState<string>(
    defaultSubjectCode || '',
  );
  const [selectedUnits, setSelectedUnits] = useState<number[]>([]);
  const [selectedDifficulty, setSelectedDifficulty] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [scope, setScope] = useState<'ALL' | 'MINE' | 'SHARED'>('ALL');
  const [page, setPage] = useState<number>(1);
  const pageSize = 10;

  // Selected question IDs to import
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [actionError, setActionError] = useState<string | null>(null);

  // Shortcut "Create Question" modal
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  // Queries
  const { data: rawSubjects } = useListBankSubjectsQuery(undefined, {
    skip: !isOpen,
  });
  const subjects = useMemo<CatalogSubjectItem[]>(
    () =>
      Array.isArray(rawSubjects)
        ? rawSubjects
        : (rawSubjects as any)?.items || [],
    [rawSubjects],
  );

  const queryParams = useMemo(() => {
    return {
      subjectCode: selectedSubject || undefined,
      units: selectedUnits.length > 0 ? selectedUnits : undefined,
      difficulty: selectedDifficulty || undefined,
      search: searchQuery.trim() || undefined,
      onlyMine: scope === 'MINE' ? true : undefined,
      page,
      pageSize,
    };
  }, [selectedSubject, selectedUnits, selectedDifficulty, searchQuery, scope, page, pageSize]);

  const { data: bankData, isLoading, isFetching } = useListBankQuestionsQuery(
    queryParams,
    { skip: !isOpen },
  );

  const [addQuestionsFromBank, { isLoading: isAdding }] =
    useAddQuestionsFromBankToQuizMutation();

  if (!isOpen) return null;

  const questionsList = bankData?.items || [];
  const totalCount = bankData?.total || 0;
  const totalPages = Math.ceil(totalCount / pageSize) || 1;

  // Set of existing question IDs in this quiz to prevent re-adding
  const existingSet = new Set(existingBankQuestionIds);

  // Toggle selection
  const handleToggleSelect = (qId: string) => {
    if (existingSet.has(qId)) return;
    setSelectedIds((prev) =>
      prev.includes(qId) ? prev.filter((id) => id !== qId) : [...prev, qId],
    );
  };

  // Select all on this page that are not already added
  const selectableOnPage = questionsList.filter((q) => !existingSet.has(q.id));
  const allSelectableChosen =
    selectableOnPage.length > 0 &&
    selectableOnPage.every((q) => selectedIds.includes(q.id));

  const handleToggleSelectAllPage = () => {
    if (allSelectableChosen) {
      const pageIds = new Set(selectableOnPage.map((q) => q.id));
      setSelectedIds((prev) => prev.filter((id) => !pageIds.has(id)));
    } else {
      const toAdd = selectableOnPage
        .map((q) => q.id)
        .filter((id) => !selectedIds.includes(id));
      setSelectedIds((prev) => [...prev, ...toAdd]);
    }
  };

  // Toggle Unit Filter (1 to 5)
  const handleToggleUnit = (u: number) => {
    setSelectedUnits((prev) =>
      prev.includes(u) ? prev.filter((item) => item !== u) : [...prev, u],
    );
    setPage(1);
  };

  // Handle Add to Quiz
  const handleAddSelected = async () => {
    if (selectedIds.length === 0) return;
    setActionError(null);

    const totalAfterAdd = existingQuestionsCount + selectedIds.length;
    if (totalAfterAdd > 100) {
      setActionError(
        `Cannot add ${selectedIds.length} questions. A quiz may contain at most 100 questions (currently ${existingQuestionsCount}).`,
      );
      return;
    }

    try {
      await addQuestionsFromBank({
        quizId,
        bankQuestionIds: selectedIds,
      }).unwrap();
      setSelectedIds([]);
      if (onQuestionsAdded) onQuestionsAdded();
      onClose();
    } catch (err: any) {
      const msg =
        err?.data?.message ||
        err?.message ||
        'Failed to add selected questions from bank.';
      setActionError(msg);
    }
  };

  // Callback after creating a new question via shortcut
  const handleQuestionCreated = (newQ: BankQuestionDetail) => {
    setSelectedIds((prev) => [...prev, newQ.id]);
    setIsCreateModalOpen(false);
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
        <div className="relative w-full h-full sm:h-auto sm:max-h-[92vh] sm:max-w-4xl sm:rounded-2xl bg-card border border-border shadow-2xl flex flex-col overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-border px-5 py-3.5 bg-muted/20 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-primary/10 text-primary">
                <BookOpen className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-bold text-foreground">
                  Select Questions from Bank
                </h2>
                <p className="text-xs text-muted-foreground">
                  Importing into quiz: <span className="font-semibold text-foreground">{quizTitle}</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsCreateModalOpen(true)}
                className="gap-1.5 text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Question</span>
              </Button>

              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="p-4 border-b border-border bg-muted/10 space-y-3 shrink-0">
            {actionError && (
              <Alert variant="destructive" className="py-2">
                <AlertCircle className="w-4 h-4" />
                <AlertDescription className="text-xs font-medium">
                  {actionError}
                </AlertDescription>
              </Alert>
            )}

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              {/* Search */}
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-2.5" />
                <Input
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search questions by text or formula..."
                  className="pl-9 h-9 text-xs"
                />
              </div>

              {/* Subject dropdown */}
              <select
                value={selectedSubject}
                onChange={(e) => {
                  setSelectedSubject(e.target.value);
                  setPage(1);
                }}
                className="rounded-md border border-input bg-background px-3 py-2 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:max-w-[240px]"
              >
                <option value="">All Subjects</option>
                {(subjects ?? []).map((sub) => (
                  <option key={sub.id} value={sub.code}>
                    {sub.code} — {sub.name} {sub.taughtByMe ? '★' : ''}
                  </option>
                ))}
              </select>

              {/* Scope Switch: All vs Mine */}
              <div className="flex items-center rounded-lg border border-border bg-background p-0.5 text-xs font-medium shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setScope('ALL');
                    setPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    scope === 'ALL'
                      ? 'bg-primary text-primary-foreground font-semibold shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  All Questions
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScope('MINE');
                    setPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    scope === 'MINE'
                      ? 'bg-primary text-primary-foreground font-semibold shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  My Questions
                </button>
              </div>
            </div>

            {/* Units Multi-Select Filter (Units 1 to 5) */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs">
              <span className="text-muted-foreground font-semibold shrink-0">
                Filter Units:
              </span>
              {[1, 2, 3, 4, 5].map((u) => {
                const isSelected = selectedUnits.includes(u);
                return (
                  <button
                    key={u}
                    type="button"
                    onClick={() => handleToggleUnit(u)}
                    className={`px-2.5 py-0.5 rounded-full border text-xs font-semibold transition-all ${
                      isSelected
                        ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                        : 'border-border bg-background hover:bg-muted text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    Unit {u}
                  </button>
                );
              })}
              {selectedUnits.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedUnits([])}
                  className="text-xs text-muted-foreground hover:text-foreground underline ml-1"
                >
                  Clear units
                </button>
              )}
              <span className="text-muted-foreground font-semibold shrink-0 ml-3">
                Difficulty:
              </span>
              {[
                { value: '', label: 'All' },
                { value: 'EASY', label: 'Easy' },
                { value: 'MEDIUM', label: 'Medium' },
                { value: 'HARD', label: 'Hard' },
              ].map((d) => (
                <button
                  key={d.value || 'ALL'}
                  type="button"
                  onClick={() => {
                    setSelectedDifficulty(d.value);
                    setPage(1);
                  }}
                  className={`px-2.5 py-0.5 rounded-full border text-xs font-semibold transition-all ${
                    selectedDifficulty === d.value
                      ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                      : 'border-border bg-background hover:bg-muted text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          {/* Question List Header: Select all on page + Counter */}
          <div className="px-5 py-2.5 bg-muted/30 border-b border-border flex items-center justify-between text-xs shrink-0">
            <label className="flex items-center gap-2 cursor-pointer font-medium text-foreground">
              <input
                type="checkbox"
                checked={allSelectableChosen}
                onChange={handleToggleSelectAllPage}
                disabled={selectableOnPage.length === 0}
                className="accent-primary h-4 w-4 rounded"
              />
              <span>Select all on this page ({selectableOnPage.length})</span>
            </label>

            <div className="font-semibold text-muted-foreground">
              <span className="text-primary font-bold">{selectedIds.length} selected</span>
              <span className="mx-1.5">•</span>
              <span>{existingQuestionsCount} in quiz</span>
              <span className="mx-1.5">•</span>
              <span>100 maximum</span>
            </div>
          </div>

          {/* Questions Scrollable Body */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {isLoading || isFetching ? (
              <div className="py-16 text-center space-y-2">
                <Loader2 className="w-7 h-7 animate-spin text-primary mx-auto" />
                <p className="text-xs text-muted-foreground">Loading question bank...</p>
              </div>
            ) : questionsList.length === 0 ? (
              <div className="py-16 text-center space-y-3 border-2 border-dashed border-border rounded-xl">
                <BookOpen className="w-10 h-10 text-muted-foreground/40 mx-auto" />
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-foreground">
                    No questions found matching your filters.
                  </p>
                  <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                    Try adjusting your subject or unit filters, or create a new question for the bank.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsCreateModalOpen(true)}
                  className="gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create First Question</span>
                </Button>
              </div>
            ) : (
              questionsList.map((q) => {
                const isAlreadyInQuiz = existingSet.has(q.id);
                const isSelected = selectedIds.includes(q.id);

                return (
                  <div
                    key={q.id}
                    onClick={() => {
                      if (!isAlreadyInQuiz) handleToggleSelect(q.id);
                    }}
                    className={`rounded-xl border p-4 transition-all space-y-3 ${
                      isAlreadyInQuiz
                        ? 'opacity-60 bg-muted/20 border-border cursor-not-allowed'
                        : isSelected
                        ? 'border-primary bg-primary/5 ring-1 ring-primary shadow-xs cursor-pointer'
                        : 'border-border bg-card hover:border-primary/40 hover:bg-muted/10 cursor-pointer'
                    }`}
                  >
                    {/* Top Row: Checkbox, Metadata Badges & Author */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={isSelected || isAlreadyInQuiz}
                          disabled={isAlreadyInQuiz}
                          onChange={() => handleToggleSelect(q.id)}
                          className="accent-primary h-4 w-4 rounded"
                        />
                        <Badge variant="outline" className="text-[11px] font-bold">
                          {q.subjectCode}
                        </Badge>
                        <Badge variant="secondary" className="text-[11px]">
                          Unit {q.unit}
                        </Badge>
                        <Badge
                          variant="outline"
                          className={`text-[10px] font-semibold ${
                            q.difficulty === 'EASY'
                              ? 'text-emerald-600 border-emerald-300'
                              : q.difficulty === 'HARD'
                              ? 'text-rose-600 border-rose-300'
                              : 'text-amber-600 border-amber-300'
                          }`}
                        >
                          {q.difficulty === 'EASY'
                            ? 'Easy'
                            : q.difficulty === 'HARD'
                            ? 'Hard'
                            : 'Medium'}
                        </Badge>
                        {q.isPrivate ? (
                          <Badge variant="outline" className="text-[10px] gap-1 text-amber-600 border-amber-300">
                            <Lock className="w-2.5 h-2.5" /> Private
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px] gap-1 text-emerald-600 border-emerald-300">
                            <Globe className="w-2.5 h-2.5" /> Shared
                          </Badge>
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                        {isAlreadyInQuiz && (
                          <Badge variant="secondary" className="text-[10px] bg-muted font-medium">
                            Already in Quiz
                          </Badge>
                        )}
                        <span className="flex items-center gap-1">
                          <User className="w-3 h-3" />
                          <span>{q.authorName || 'Teacher'}</span>
                        </span>
                      </div>
                    </div>

                    {/* Question Text with KaTeX */}
                    <div className="pl-6 text-sm font-medium text-foreground leading-relaxed">
                      <MathText content={q.text} />
                    </div>

                    {/* Options list with correct indicator */}
                    <div className="pl-6 grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs">
                      {q.options?.map((opt, optIdx) => (
                        <div
                          key={opt.id}
                          className={`p-2 rounded-lg border flex items-center gap-2 ${
                            opt.isCorrect
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 font-medium'
                              : 'border-border/60 bg-muted/20 text-muted-foreground'
                          }`}
                        >
                          <span className="font-mono font-bold text-[10px] w-4">
                            {String.fromCharCode(65 + optIdx)}.
                          </span>
                          <div className="flex-1 min-w-0">
                            <MathText content={opt.text} />
                          </div>
                          {opt.isCorrect && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer: Pagination & Add Selected Button */}
          <div className="flex items-center justify-between border-t border-border px-5 py-3.5 bg-muted/10 shrink-0">
            {/* Pagination */}
            <div className="flex items-center gap-2 text-xs">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1 || isLoading}
                className="h-8 px-2.5"
              >
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <span className="text-muted-foreground">
                Page <span className="font-semibold text-foreground">{page}</span> of{' '}
                <span className="font-semibold text-foreground">{totalPages}</span>
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages || isLoading}
                className="h-8 px-2.5"
              >
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={onClose}
                disabled={isAdding}
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={handleAddSelected}
                disabled={selectedIds.length === 0 || isAdding}
                className="gap-1.5 font-semibold"
              >
                {isAdding ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Adding Questions...</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4" />
                    <span>Add Selected ({selectedIds.length})</span>
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Embedded Shortcut for Creating Question */}
      <BankQuestionModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        defaultSubjectCode={selectedSubject}
        onQuestionCreated={handleQuestionCreated}
      />
    </>
  );
}
