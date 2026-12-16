import * as React from 'react';
import {
  useListCatalogBatchesQuery,
  useGetTeacherLecturesTodayQuery,
  useListBankSubjectsQuery,
  useGetBankDifficultyCountsQuery,
  useSampleBankQuestionsMutation,
  useCreateQuizDraftMutation,
  useAddQuestionsFromBankToQuizMutation,
  useScheduleQuizMutation,
} from '../../api/apiSlice';
import {
  BankDifficulty,
  SubGroup,
  type BankQuestionDetail,
  type CatalogSubjectItem,
} from '@xconnect/contracts';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Badge } from '../ui/badge';
import { Alert, AlertDescription } from '../ui/alert';
import { MathText } from '@xconnect/ui';
import {
  X,
  Sparkles,
  Loader2,
  AlertCircle,
  RefreshCw,
  ArrowLeft,
  CheckCircle2,
} from 'lucide-react';

interface AutoQuizCreatorModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function AutoQuizCreatorModal({
  isOpen,
  onClose,
}: AutoQuizCreatorModalProps) {
  const [step, setStep] = React.useState<'CONFIGURE' | 'PREVIEW'>('CONFIGURE');

  // Quiz metadata
  const [title, setTitle] = React.useState('');
  const [batchId, setBatchId] = React.useState('');
  const [subGroup, setSubGroup] = React.useState<SubGroup | ''>('');
  const [lectureId, setLectureId] = React.useState('');
  const [whenMode, setWhenMode] = React.useState<'DRAFT' | 'SCHEDULE'>('SCHEDULE');
  const [startsAt, setStartsAt] = React.useState('');
  const [durationMinutes, setDurationMinutes] = React.useState(30);

  // Subject & Difficulty Distribution
  const [subjectCode, setSubjectCode] = React.useState('');
  const [easyCount, setEasyCount] = React.useState(0);
  const [mediumCount, setMediumCount] = React.useState(0);
  const [hardCount, setHardCount] = React.useState(0);

  // Preview state
  const [previewQuestions, setPreviewQuestions] = React.useState<
    BankQuestionDetail[]
  >([]);
  const [swappingIndex, setSwappingIndex] = React.useState<number | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const { data: batchesData } = useListCatalogBatchesQuery(
    { pageSize: 100 },
    { skip: !isOpen },
  );
  const { data: todayLectures } = useGetTeacherLecturesTodayQuery(undefined, {
    skip: !isOpen,
  });
  const { data: rawSubjects } = useListBankSubjectsQuery(undefined, {
    skip: !isOpen,
  });
  const subjects = React.useMemo<CatalogSubjectItem[]>(
    () =>
      Array.isArray(rawSubjects)
        ? rawSubjects
        : (rawSubjects as any)?.items || [],
    [rawSubjects],
  );

  const { data: counts, isFetching: isLoadingCounts } =
    useGetBankDifficultyCountsQuery(subjectCode, {
      skip: !isOpen || !subjectCode,
    });

  const [sampleQuestions, { isLoading: isSampling }] =
    useSampleBankQuestionsMutation();
  const [createQuizDraft, { isLoading: isCreating }] =
    useCreateQuizDraftMutation();
  const [addQuestionsFromBank, { isLoading: isAddingQuestions }] =
    useAddQuestionsFromBankToQuizMutation();
  const [scheduleQuiz, { isLoading: isScheduling }] = useScheduleQuizMutation();

  const isSubmitting = isCreating || isAddingQuestions || isScheduling;

  React.useEffect(() => {
    if (isOpen) {
      const d = new Date(Date.now() + 3600000);
      d.setSeconds(0, 0);
      const localIso = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16);

      setStep('CONFIGURE');
      setTitle('');
      setBatchId(batchesData?.items?.[0]?.id || '');
      setSubGroup('');
      setLectureId('');
      setWhenMode('SCHEDULE');
      setStartsAt(localIso);
      setDurationMinutes(30);
      setSubjectCode(subjects[0]?.code || '');
      setEasyCount(0);
      setMediumCount(0);
      setHardCount(0);
      setPreviewQuestions([]);
      setErrorMsg(null);
    }
  }, [isOpen, batchesData, subjects]);

  if (!isOpen) return null;

  const totalRequested = easyCount + mediumCount + hardCount;
  const maxEasy = counts?.EASY ?? 0;
  const maxMedium = counts?.MEDIUM ?? 0;
  const maxHard = counts?.HARD ?? 0;

  const hasInvalidCounts =
    totalRequested <= 0 ||
    easyCount > maxEasy ||
    mediumCount > maxMedium ||
    hardCount > maxHard;

  const handleLectureChange = (selectedLectureId: string) => {
    setLectureId(selectedLectureId);
    if (selectedLectureId && Array.isArray(todayLectures)) {
      const selected = todayLectures.find((l) => l.id === selectedLectureId);
      if (selected) {
        setBatchId(selected.batchId);
        if (selected.subGroupKey && selected.subGroupKey !== 'ALL') {
          setSubGroup(selected.subGroupKey as SubGroup);
        } else {
          setSubGroup('');
        }
      }
    }
  };

  const handleGeneratePreview = async () => {
    setErrorMsg(null);
    if (!title.trim()) {
      setErrorMsg('Please enter a quiz title.');
      return;
    }
    if (!batchId) {
      setErrorMsg('Please select a target batch.');
      return;
    }
    if (!subjectCode) {
      setErrorMsg('Please select a subject.');
      return;
    }
    if (hasInvalidCounts) {
      setErrorMsg(
        'Please specify valid question counts within the available pool for each difficulty.',
      );
      return;
    }

    try {
      const sampled = await sampleQuestions({
        subjectCode,
        easyCount,
        mediumCount,
        hardCount,
      }).unwrap();
      setPreviewQuestions(sampled);
      setStep('PREVIEW');
    } catch (err: any) {
      setErrorMsg(
        err?.data?.message || err?.message || 'Failed to generate quiz preview.',
      );
    }
  };

  const handleSwapQuestion = async (index: number) => {
    const target = previewQuestions[index];
    if (!target) return;
    setErrorMsg(null);
    setSwappingIndex(index);

    try {
      const excludeIds = previewQuestions.map((q) => q.id);
      const diff = target.difficulty || BankDifficulty.MEDIUM;
      const replacements = await sampleQuestions({
        subjectCode,
        easyCount: diff === BankDifficulty.EASY ? 1 : 0,
        mediumCount: diff === BankDifficulty.MEDIUM ? 1 : 0,
        hardCount: diff === BankDifficulty.HARD ? 1 : 0,
        excludeIds,
      }).unwrap();

      if (replacements.length > 0) {
        setPreviewQuestions((prev) =>
          prev.map((item, idx) => (idx === index ? replacements[0] : item)),
        );
      }
    } catch (err: any) {
      setErrorMsg(
        err?.data?.message ||
          err?.message ||
          'No more alternative questions of this difficulty available to swap.',
      );
    } finally {
      setSwappingIndex(null);
    }
  };

  const handleConfirmAndCreate = async () => {
    setErrorMsg(null);
    let parsedStartsAt: string | undefined;
    if (whenMode === 'SCHEDULE') {
      const d = new Date(startsAt);
      if (!startsAt || isNaN(d.getTime()) || d.getTime() <= Date.now()) {
        setErrorMsg('Please select a valid future start date and time.');
        return;
      }
      parsedStartsAt = d.toISOString();
    }

    try {
      const created = await createQuizDraft({
        title: title.trim(),
        batchId,
        subGroup: subGroup || null,
        lectureId: lectureId || null,
        startsAt: parsedStartsAt,
        durationMinutes,
      }).unwrap();

      await addQuestionsFromBank({
        quizId: created.id,
        bankQuestionIds: previewQuestions.map((q) => q.id),
      }).unwrap();

      if (whenMode === 'SCHEDULE' && parsedStartsAt) {
        await scheduleQuiz({
          id: created.id,
          startsAt: parsedStartsAt,
          durationMinutes,
        }).unwrap();
      }

      onClose();
    } catch (err: any) {
      setErrorMsg(
        err?.data?.message || err?.message || 'Failed to create quiz.',
      );
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-xs">
      <div className="relative w-full max-w-4xl max-h-[92vh] rounded-2xl bg-card border border-border shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-muted/20 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-primary/10 text-primary">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-foreground">
                Auto Quiz Creator
              </h2>
              <p className="text-xs text-muted-foreground">
                {step === 'CONFIGURE'
                  ? 'Select subject and difficulty distribution to generate a balanced quiz'
                  : `Preview (${previewQuestions.length} questions) — swap any question before confirming`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {errorMsg && (
            <Alert variant="destructive">
              <AlertCircle className="w-4 h-4" />
              <AlertDescription className="text-xs">{errorMsg}</AlertDescription>
            </Alert>
          )}

          {step === 'CONFIGURE' ? (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs font-semibold">Quiz Title *</Label>
                  <Input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Unit 1-3 Balanced Assessment"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Target Batch *</Label>
                  <select
                    value={batchId}
                    onChange={(e) => setBatchId(e.target.value)}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-medium"
                  >
                    <option value="" disabled>
                      Select Batch...
                    </option>
                    {(batchesData?.items || []).map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.code} ({b.academicYear})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">
                    Attach to Today&apos;s Lecture (Optional)
                  </Label>
                  <select
                    value={lectureId}
                    onChange={(e) => handleLectureChange(e.target.value)}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-medium"
                  >
                    <option value="">Standalone Quiz</option>
                    {(Array.isArray(todayLectures) ? todayLectures : []).map(
                      (l) => (
                        <option key={l.id} value={l.id}>
                          P{l.periodNumber} • {l.subjectCode} ({l.batchCode})
                        </option>
                      ),
                    )}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Mode</Label>
                  <select
                    value={whenMode}
                    onChange={(e) =>
                      setWhenMode(e.target.value as 'DRAFT' | 'SCHEDULE')
                    }
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-medium"
                  >
                    <option value="SCHEDULE">Publish &amp; Schedule Now</option>
                    <option value="DRAFT">Save as Draft</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">
                    Duration (minutes) *
                  </Label>
                  <Input
                    type="number"
                    min={1}
                    max={180}
                    value={durationMinutes}
                    onChange={(e) =>
                      setDurationMinutes(Math.max(1, Number(e.target.value)))
                    }
                  />
                </div>

                {whenMode === 'SCHEDULE' && (
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label className="text-xs font-semibold">
                      Starts At *
                    </Label>
                    <Input
                      type="datetime-local"
                      value={startsAt}
                      onChange={(e) => setStartsAt(e.target.value)}
                    />
                  </div>
                )}
              </div>

              {/* Subject & Difficulty Distribution */}
              <div className="rounded-2xl border border-border bg-muted/20 p-4 space-y-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">
                    Question Bank Subject *
                  </Label>
                  <select
                    value={subjectCode}
                    onChange={(e) => {
                      setSubjectCode(e.target.value);
                      setEasyCount(0);
                      setMediumCount(0);
                      setHardCount(0);
                    }}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-medium"
                  >
                    <option value="" disabled>
                      Select Subject...
                    </option>
                    {subjects.map((s) => (
                      <option key={s.id} value={s.code}>
                        {s.code} — {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                {subjectCode && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {[
                      {
                        label: 'Easy',
                        value: easyCount,
                        setter: setEasyCount,
                        available: maxEasy,
                        color: 'text-emerald-600',
                      },
                      {
                        label: 'Medium',
                        value: mediumCount,
                        setter: setMediumCount,
                        available: maxMedium,
                        color: 'text-amber-600',
                      },
                      {
                        label: 'Hard',
                        value: hardCount,
                        setter: setHardCount,
                        available: maxHard,
                        color: 'text-rose-600',
                      },
                    ].map((tier) => (
                      <div
                        key={tier.label}
                        className="p-3 rounded-xl border bg-card space-y-1.5"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className={`font-bold ${tier.color}`}>
                            {tier.label}
                          </span>
                          <span className="text-muted-foreground">
                            {isLoadingCounts
                              ? '...'
                              : `${tier.available} available`}
                          </span>
                        </div>
                        <Input
                          type="number"
                          min={0}
                          max={tier.available}
                          value={tier.value}
                          onChange={(e) =>
                            tier.setter(
                              Math.max(
                                0,
                                Math.min(
                                  tier.available,
                                  parseInt(e.target.value || '0', 10),
                                ),
                              ),
                            )
                          }
                        />
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="text-muted-foreground">
                    Pool total for {subjectCode || '—'}:{' '}
                    <strong>{counts?.total ?? 0}</strong> questions
                  </span>
                  <span className="font-bold text-foreground">
                    Total Selected: {totalRequested} question(s)
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {previewQuestions.map((q, idx) => (
                <div
                  key={q.id}
                  className="rounded-xl border border-border bg-card p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-muted-foreground">
                        Q{idx + 1}
                      </span>
                      <Badge variant="secondary" className="text-[10px]">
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
                        {q.difficulty}
                      </Badge>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={swappingIndex !== null}
                      onClick={() => handleSwapQuestion(idx)}
                      className="h-7 px-2.5 text-xs gap-1"
                    >
                      <RefreshCw
                        className={`w-3 h-3 ${
                          swappingIndex === idx ? 'animate-spin' : ''
                        }`}
                      />
                      <span>Swap</span>
                    </Button>
                  </div>

                  <div className="text-sm font-medium text-foreground">
                    <MathText text={q.text} />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                    {q.options.map((opt, oIdx) => (
                      <div
                        key={opt.id}
                        className={`px-2.5 py-1.5 rounded-lg border ${
                          opt.isCorrect
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-medium'
                            : 'border-border/60 bg-muted/20 text-muted-foreground'
                        }`}
                      >
                        {String.fromCharCode(65 + oIdx)}.{' '}
                        <MathText text={opt.text} />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-border bg-muted/20 flex items-center justify-between shrink-0">
          {step === 'PREVIEW' ? (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => setStep('CONFIGURE')}
                disabled={isSubmitting}
                className="gap-1.5"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back</span>
              </Button>
              <Button
                type="button"
                onClick={handleConfirmAndCreate}
                disabled={isSubmitting || previewQuestions.length === 0}
                className="gap-1.5"
              >
                {isSubmitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                <span>Confirm &amp; Create Quiz</span>
              </Button>
            </>
          ) : (
            <>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button
                type="button"
                onClick={handleGeneratePreview}
                disabled={isSampling || hasInvalidCounts}
                className="gap-1.5"
              >
                {isSampling ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>Generate Preview</span>
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
