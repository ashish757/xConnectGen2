import { useState, useMemo } from 'react';
import { useSelector } from 'react-redux';
import type { RootState } from '../../store/store';
import {
  useListBankQuestionsQuery,
  useListBankSubjectsQuery,
  useDeleteBankQuestionMutation,
  useGetTeacherProfileQuery,
} from '../../api/apiSlice';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Badge } from '../ui/badge';
import { Alert, AlertDescription } from '../ui/alert';
import { MathText } from '@xconnect/ui';
import { BankQuestionModal } from './BankQuestionModal';
import {
  Search,
  Plus,
  BookOpen,
  Lock,
  Globe,
  Edit2,
  Trash2,
  User,
  ChevronLeft,
  ChevronRight,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Info,
} from 'lucide-react';
import type { BankQuestionDetail, CatalogSubjectItem } from '@xconnect/contracts';

interface TeacherQuestionBankSectionProps {
  /** Optional initial subject code filter */
  initialSubjectCode?: string;
  /** Optional callback when a question is added/updated */
  onQuestionChanged?: () => void;
}

export function TeacherQuestionBankSection({
  initialSubjectCode = '',
  onQuestionChanged,
}: TeacherQuestionBankSectionProps) {
  const user = useSelector((state: RootState) => state.auth.user);

  // Filter states
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedSubject, setSelectedSubject] = useState<string>(initialSubjectCode);
  const [selectedUnits, setSelectedUnits] = useState<number[]>([]);
  const [selectedDifficulty, setSelectedDifficulty] = useState<string>('');
  const [scope, setScope] = useState<'ALL' | 'MINE' | 'SHARED'>('ALL');
  const [page, setPage] = useState<number>(1);
  const pageSize = 12;

  // Modals & Action states
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingQuestion, setEditingQuestion] =
    useState<BankQuestionDetail | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Queries & Mutations
  const { data: profile } = useGetTeacherProfileQuery(undefined, {
    skip: !user || user.role !== 'TEACHER',
  });
  const { data: rawSubjects, isLoading: isLoadingSubjects } =
    useListBankSubjectsQuery();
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

  const {
    data: bankData,
    isLoading: isLoadingQuestions,
    isFetching,
    refetch,
  } = useListBankQuestionsQuery(queryParams);

  const [deleteBankQuestion, { isLoading: isDeleting }] =
    useDeleteBankQuestionMutation();

  const questions = bankData?.items || [];
  const totalCount = bankData?.total || 0;
  const totalPages = Math.ceil(totalCount / pageSize) || 1;

  // Unit filter toggle
  const handleToggleUnit = (u: number) => {
    setSelectedUnits((prev) =>
      prev.includes(u) ? prev.filter((item) => item !== u) : [...prev, u],
    );
    setPage(1);
  };

  // Open Create
  const handleOpenCreate = () => {
    setEditingQuestion(null);
    setIsModalOpen(true);
  };

  // Open Edit
  const handleOpenEdit = (q: BankQuestionDetail) => {
    setEditingQuestion(q);
    setIsModalOpen(true);
  };

  // Handle Delete
  const handleDelete = async (q: BankQuestionDetail) => {
    if (
      !window.confirm(
        'Are you sure you want to delete this question from the question bank? This action cannot be undone.',
      )
    ) {
      return;
    }

    setActionError(null);
    setActionSuccess(null);
    try {
      await deleteBankQuestion(q.id).unwrap();
      setActionSuccess('Question deleted successfully from Question Bank.');
      onQuestionChanged?.();
    } catch (err: any) {
      const msg =
        err?.data?.message || err?.message || 'Failed to delete question.';
      setActionError(msg);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-section Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/80 pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-primary/10 text-primary">
              <BookOpen className="w-5 h-5" />
            </div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              Question Bank
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground">
            Centralized repository of academic questions with LaTeX formulas, units, and shared college access.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            onClick={handleOpenCreate}
            className="gap-2 font-semibold shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>Add Question</span>
          </Button>
        </div>
      </div>

      {/* Action Alerts */}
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

      {/* Filter Toolbar */}
      <div className="rounded-2xl border border-border bg-card p-4 space-y-3.5 shadow-2xs">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          {/* Search */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-2.5" />
            <Input
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search question statements or formulas..."
              className="pl-9 h-9 text-xs"
            />
          </div>

          {/* Subject Select */}
          <select
            value={selectedSubject}
            onChange={(e) => {
              setSelectedSubject(e.target.value);
              setPage(1);
            }}
            disabled={isLoadingSubjects}
            className="rounded-md border border-input bg-background px-3 py-2 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:max-w-[260px]"
          >
            <option value="">All Subjects</option>
            {(subjects ?? []).map((sub) => (
              <option key={sub.id} value={sub.code}>
                {sub.code} — {sub.name} {sub.taughtByMe ? '★ (Taught by me)' : ''}
              </option>
            ))}
          </select>

          {/* Scope Switch */}
          <div className="flex items-center rounded-lg border border-border bg-muted/40 p-0.5 text-xs font-medium shrink-0">
            <button
              type="button"
              onClick={() => {
                setScope('ALL');
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-md transition-colors ${
                scope === 'ALL'
                  ? 'bg-card text-foreground font-semibold shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => {
                setScope('MINE');
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-md transition-colors ${
                scope === 'MINE'
                  ? 'bg-card text-foreground font-semibold shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              My Questions
            </button>
          </div>
        </div>

        {/* Unit Multi-Select Filter */}
        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-border/50 text-xs">
          <span className="text-muted-foreground font-semibold shrink-0">
            Units:
          </span>
          {[1, 2, 3, 4, 5].map((u) => {
            const isSelected = selectedUnits.includes(u);
            return (
              <button
                key={u}
                type="button"
                onClick={() => handleToggleUnit(u)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold border transition-all ${
                  isSelected
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background hover:bg-muted text-muted-foreground border-border'
                }`}
              >
                Unit {u}
              </button>
            );
          })}
          {selectedUnits.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectedUnits([]);
                setPage(1);
              }}
              className="text-xs text-muted-foreground hover:text-foreground underline ml-2"
            >
              Clear units
            </button>
          )}
          <span className="text-muted-foreground font-semibold shrink-0 ml-4">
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
              className={`px-2.5 py-1 rounded-md text-xs font-semibold border transition-all ${
                selectedDifficulty === d.value
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-background hover:bg-muted text-muted-foreground border-border'
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content Area */}
      {isLoadingQuestions ? (
        <div className="py-20 flex flex-col items-center justify-center text-muted-foreground gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
          <p className="text-sm font-medium">Loading question bank...</p>
        </div>
      ) : questions.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-border p-12 text-center space-y-4 bg-muted/10">
          <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center mx-auto text-muted-foreground">
            <BookOpen className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h3 className="font-semibold text-foreground text-base">
              No questions found
            </h3>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              {searchQuery || selectedSubject || selectedUnits.length > 0
                ? 'Try adjusting your filters or search terms to find questions.'
                : 'Get started by creating your first question in the question bank.'}
            </p>
          </div>
          <Button onClick={handleOpenCreate} size="sm" className="gap-2">
            <Plus className="w-4 h-4" />
            <span>Create Question</span>
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {questions.map((q) => {
            const isAuthor =
              (user && user.userId === q.authorTeacherId) ||
              (profile && profile.id === q.authorTeacherId);

            return (
              <div
                key={q.id}
                className="rounded-2xl border border-border bg-card p-5 space-y-3.5 shadow-2xs hover:border-primary/40 hover:shadow-sm transition-all flex flex-col justify-between"
              >
                <div className="space-y-3">
                  {/* Top Row: Subject, Unit, Privacy Badges & Actions */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline" className="font-bold text-xs">
                        {q.subjectCode}
                      </Badge>
                      <Badge variant="secondary" className="text-xs">
                        Unit {q.unit}
                      </Badge>
                      <Badge
                        variant="outline"
                        className={`text-[10px] font-semibold ${
                          q.difficulty === 'EASY'
                            ? 'text-emerald-600 border-emerald-300 dark:border-emerald-700'
                            : q.difficulty === 'HARD'
                            ? 'text-rose-600 border-rose-300 dark:border-rose-700'
                            : 'text-amber-600 border-amber-300 dark:border-amber-700'
                        }`}
                      >
                        {q.difficulty === 'EASY'
                          ? 'Easy'
                          : q.difficulty === 'HARD'
                          ? 'Hard'
                          : 'Medium'}
                      </Badge>
                      {q.isPrivate ? (
                        <Badge
                          variant="outline"
                          className="text-[10px] gap-1 text-amber-600 border-amber-300 dark:border-amber-700"
                        >
                          <Lock className="w-2.5 h-2.5" /> Private
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="text-[10px] gap-1 text-emerald-600 border-emerald-300 dark:border-emerald-700"
                        >
                          <Globe className="w-2.5 h-2.5" /> Shared
                        </Badge>
                      )}
                    </div>

                    {/* Author Edit/Delete or Read-Only Tooltip */}
                    {isAuthor ? (
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleOpenEdit(q)}
                          title="Edit Question"
                          className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDelete(q)}
                          disabled={isDeleting}
                          title="Delete Question"
                          className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    ) : (
                      <div
                        title="Shared question from another faculty member (Read-only)"
                        className="flex items-center gap-1 text-[11px] text-muted-foreground font-medium px-2 py-0.5 rounded bg-muted"
                      >
                        <Info className="w-3 h-3 text-muted-foreground" />
                        <span>Read-only</span>
                      </div>
                    )}
                  </div>

                  {/* Question Statement rendered with KaTeX */}
                  <div className="text-sm font-semibold text-foreground leading-relaxed">
                    <MathText content={q.text} />
                  </div>

                  {/* Options Preview */}
                  <div className="space-y-1.5 pt-1">
                    {q.options?.map((opt, optIdx) => (
                      <div
                        key={opt.id}
                        className={`p-2 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                          opt.isCorrect
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 font-medium'
                            : 'border-border/60 bg-muted/20 text-muted-foreground'
                        }`}
                      >
                        <div className="flex items-center gap-2 flex-1 min-w-0">
                          <span className="font-mono font-bold text-[10px] w-4 text-muted-foreground">
                            {String.fromCharCode(65 + optIdx)}.
                          </span>
                          <div className="flex-1 min-w-0">
                            <MathText content={opt.text} />
                          </div>
                        </div>
                        {opt.isCorrect && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Card Bottom Meta: Author & Date */}
                <div className="pt-3 border-t border-border/50 flex items-center justify-between text-[11px] text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    <User className="w-3 h-3 text-muted-foreground" />
                    <span>{q.authorName || 'Teacher'}</span>
                  </span>
                  <span>
                    {new Date(q.createdAt).toLocaleDateString([], {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination Controls */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-4 border-t border-border">
          <span className="text-xs text-muted-foreground">
            Page <strong className="text-foreground">{page}</strong> of{' '}
            <strong className="text-foreground">{totalPages}</strong>
          </span>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1 || isFetching}
              className="gap-1 text-xs"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Previous</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages || isFetching}
              className="gap-1 text-xs"
            >
              <span>Next</span>
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Bank Question Modal for Create / Edit */}
      <BankQuestionModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        questionToEdit={editingQuestion}
        defaultSubjectCode={selectedSubject}
        onQuestionCreated={() => {
          refetch();
          setActionSuccess(
            editingQuestion
              ? 'Question updated successfully.'
              : 'Question created successfully in Question Bank.',
          );
          onQuestionChanged?.();
        }}
      />
    </div>
  );
}
