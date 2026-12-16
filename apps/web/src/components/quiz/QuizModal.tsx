import * as React from 'react';
import {
  useCreateQuizDraftMutation,
  useUpdateQuizMutation,
  useScheduleQuizMutation,
  useUnscheduleQuizMutation,
  useListCatalogBatchesQuery,
  useGetTeacherLecturesTodayQuery,
  useGetQuizQuery,
  useAddDirectQuestionToQuizMutation,
  useUpdateDirectQuestionInQuizMutation,
  useRemoveQuizQuestionMutation,
  useReorderQuizQuestionsMutation,
  useGetTeacherQuizResultsQuery,
  useReschedulePastQuizMutation,
} from '../../api/apiSlice';
import { SubGroup, QuizStatus, type QuizSummary } from '@xconnect/contracts';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Alert, AlertDescription } from '../ui/alert';
import { MathText } from '@xconnect/ui';
import { AddQuestionsFromBankModal } from './AddQuestionsFromBankModal';
import {
  UnifiedQuestionEditor,
  type UnifiedQuestionData,
} from './UnifiedQuestionEditor';
import {
  X,
  AlertCircle,
  Loader2,
  BookOpen,
  CalendarCheck,
  FileEdit,
  Plus,
  Trash2,
  Edit2,
  ArrowUp,
  ArrowDown,
  Shuffle,
  ShieldCheck,
  Sparkles,
  CheckCircle2,
  Users,
} from 'lucide-react';

interface QuizModalProps {
  isOpen: boolean;
  onClose: () => void;
  quiz?: QuizSummary | null;
  reschedulePastQuiz?: QuizSummary | null;
  onOpenQuestions?: (quizId: string) => void;
}

export function QuizModal({
  isOpen,
  onClose,
  quiz,
  reschedulePastQuiz,
  onOpenQuestions: _onOpenQuestions,
}: QuizModalProps) {
  const isReschedulingPast = Boolean(reschedulePastQuiz);
  const isEditing = Boolean(quiz);
  const [activeQuizId, setActiveQuizId] = React.useState<string | null>(
    quiz?.id || reschedulePastQuiz?.id || null,
  );
  const [selectedStudentIds, setSelectedStudentIds] = React.useState<string[]>([]);

  // Form Configuration State
  const [title, setTitle] = React.useState('');
  const [batchId, setBatchId] = React.useState('');
  const [subGroup, setSubGroup] = React.useState<SubGroup | ''>('');
  const [whenMode, setWhenMode] = React.useState<'DRAFT' | 'SCHEDULE'>('DRAFT');
  const [startsAt, setStartsAt] = React.useState('');
  const [durationMinutes, setDurationMinutes] = React.useState(30);
  const [lectureId, setLectureId] = React.useState<string>('');

  // Checkboxes
  const [shuffleQuestions, setShuffleQuestions] = React.useState(true);
  const [shuffleOptions, setShuffleOptions] = React.useState(true);
  const [showImmediateResult, setShowImmediateResult] = React.useState(true);

  // Local Authoring Mode inside the Right Area: 'IDLE' | 'CREATING' | 'EDITING'
  const [authoringMode, setAuthoringMode] = React.useState<
    'IDLE' | 'CREATING' | 'EDITING'
  >('IDLE');
  const [editingQuestionId, setEditingQuestionId] = React.useState<string | null>(
    null,
  );
  const [editingQuestionData, setEditingQuestionData] =
    React.useState<UnifiedQuestionData>({
      text: '',
      imageUrl: null,
      options: [
        { id: '1', text: '', imageUrl: null, isCorrect: true },
        { id: '2', text: '', imageUrl: null, isCorrect: false },
        { id: '3', text: '', imageUrl: null, isCorrect: false },
        { id: '4', text: '', imageUrl: null, isCorrect: false },
      ],
    });

  // Local draft questions if quiz has not been created on server yet
  const [localDraftQuestions, setLocalDraftQuestions] = React.useState<
    UnifiedQuestionData[]
  >([]);

  // Sub-modal for selecting from question bank
  const [isBankModalOpen, setIsBankModalOpen] = React.useState(false);

  // Status & Notifications
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [successMsg, setSuccessMsg] = React.useState<string | null>(null);

  // Queries
  const { data: batchesData } = useListCatalogBatchesQuery({ pageSize: 100 });
  const { data: todayLectures } = useGetTeacherLecturesTodayQuery();

  // Full quiz detail if activeQuizId exists
  const { data: quizDetail, refetch: refetchQuizDetail } = useGetQuizQuery(
    activeQuizId || '',
    {
      skip: !activeQuizId || !isOpen,
    },
  );

  // Original quiz results when rescheduling a past quiz (for student eligibility list)
  const { data: pastQuizResults, isLoading: isLoadingPastResults } =
    useGetTeacherQuizResultsQuery(reschedulePastQuiz?.id || '', {
      skip: !isOpen || !reschedulePastQuiz?.id,
    });

  // Mutations
  const [createQuizDraft, { isLoading: isCreating }] =
    useCreateQuizDraftMutation();
  const [updateQuiz, { isLoading: isUpdating }] = useUpdateQuizMutation();
  const [scheduleQuiz, { isLoading: isScheduling }] = useScheduleQuizMutation();
  const [unscheduleQuiz, { isLoading: isUnscheduling }] =
    useUnscheduleQuizMutation();
  const [reschedulePastQuizMutation, { isLoading: isReschedulingPastLoading }] =
    useReschedulePastQuizMutation();
  const [addDirectQuestion, { isLoading: isAddingQuestion }] =
    useAddDirectQuestionToQuizMutation();
  const [updateDirectQuestion, { isLoading: isUpdatingQuestion }] =
    useUpdateDirectQuestionInQuizMutation();
  const [removeQuizQuestion] = useRemoveQuizQuestionMutation();
  const [reorderQuizQuestions] = useReorderQuizQuestionsMutation();

  const isSaving =
    isCreating ||
    isUpdating ||
    isScheduling ||
    isUnscheduling ||
    isReschedulingPastLoading ||
    isAddingQuestion ||
    isUpdatingQuestion;

  // Convert Date to datetime-local string (YYYY-MM-DDTHH:mm)
  const toDateTimeLocal = (isoString?: string | null) => {
    if (!isoString) {
      const d = new Date(Date.now() + 3600000);
      d.setSeconds(0, 0);
      return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16);
    }
    const d = new Date(isoString);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
  };

  // Sync state when opening or switching quiz
  React.useEffect(() => {
    if (isOpen) {
      if (reschedulePastQuiz) {
        setActiveQuizId(reschedulePastQuiz.id);
        setTitle(`${reschedulePastQuiz.title} (Rescheduled)`);
        setBatchId(reschedulePastQuiz.batchId);
        setSubGroup(reschedulePastQuiz.subGroup || '');
        setLectureId('');
        setDurationMinutes(reschedulePastQuiz.durationMinutes || 30);
        setStartsAt(toDateTimeLocal());
        setWhenMode('SCHEDULE');
        setShuffleQuestions(reschedulePastQuiz.shuffleQuestions ?? true);
        setShuffleOptions(reschedulePastQuiz.shuffleOptions ?? true);
        setShowImmediateResult(reschedulePastQuiz.showImmediateResult ?? true);
        setSelectedStudentIds([]);
      } else if (quiz) {
        setActiveQuizId(quiz.id);
        setTitle(quiz.title);
        setBatchId(quiz.batchId);
        setSubGroup(quiz.subGroup || '');
        setLectureId(quiz.lectureId || '');
        setDurationMinutes(quiz.durationMinutes || 30);
        setStartsAt(toDateTimeLocal(quiz.startsAt));
        setWhenMode(
          quiz.status === QuizStatus.PUBLISHED || quiz.startsAt
            ? 'SCHEDULE'
            : 'DRAFT',
        );
        setShuffleQuestions((quiz as any).shuffleQuestions ?? true);
        setShuffleOptions((quiz as any).shuffleOptions ?? true);
        setShowImmediateResult((quiz as any).showImmediateResult ?? true);
      } else {
        setActiveQuizId(null);
        setTitle('');
        setBatchId(batchesData?.items?.[0]?.id || '');
        setSubGroup('');
        setStartsAt(toDateTimeLocal());
        setDurationMinutes(30);
        setLectureId('');
        setWhenMode('DRAFT');
        setShuffleQuestions(true);
        setShuffleOptions(true);
        setShowImmediateResult(true);
        setLocalDraftQuestions([]);
      }
      setAuthoringMode('IDLE');
      setEditingQuestionId(null);
      setErrorMsg(null);
      setSuccessMsg(null);
    }
  }, [quiz, reschedulePastQuiz, isOpen, batchesData]);

  // Pre-select only students who did not attempt the original quiz
  React.useEffect(() => {
    if (isOpen && reschedulePastQuiz && pastQuizResults?.attempts) {
      const absentIds = pastQuizResults.attempts
        .filter((att) => att.status === 'NOT_ATTEMPTED')
        .map((att) => att.studentId);
      setSelectedStudentIds(absentIds);
    }
  }, [isOpen, reschedulePastQuiz, pastQuizResults]);

  if (!isOpen) return null;

  const currentQuestions = activeQuizId
    ? quizDetail?.questions || []
    : localDraftQuestions.map((q, idx) => ({
        id: `local-${idx}`,
        position: idx + 1,
        text: q.text,
        imageUrl: q.imageUrl || null,
        bankQuestionId: null,
        options: q.options.map((opt, oIdx) => ({
          id: `local-opt-${idx}-${oIdx}`,
          position: oIdx + 1,
          text: opt.text,
          imageUrl: opt.imageUrl || null,
          isCorrect: opt.isCorrect,
        })),
      }));

  // Handle Lecture Selection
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

  // Ensure Quiz Draft Exists on Backend (returns backend quiz id)
  const ensureBackendQuiz = async (): Promise<string> => {
    if (activeQuizId) return activeQuizId;

    if (!title.trim()) {
      throw new Error('Please enter a Quiz Title before adding questions.');
    }
    if (!batchId) {
      throw new Error('Please select a Target Batch for this quiz.');
    }

    const payload: any = {
      title: title.trim(),
      batchId,
      subGroup: subGroup || null,
      lectureId: lectureId || null,
      durationMinutes,
      shuffleQuestions,
      shuffleOptions,
      showImmediateResult,
    };

    const res = await createQuizDraft(payload).unwrap();
    setActiveQuizId(res.id);

    // If there were any local questions, persist them now
    if (localDraftQuestions.length > 0) {
      for (const q of localDraftQuestions) {
        await addDirectQuestion({
          quizId: res.id,
          text: q.text,
          imageUrl: q.imageUrl || null,
          options: q.options.map((o) => ({
            text: o.text,
            imageUrl: o.imageUrl || null,
            isCorrect: o.isCorrect,
          })),
        }).unwrap();
      }
      setLocalDraftQuestions([]);
    }

    return res.id;
  };

  // Save Quiz Settings / Publish
  const handleSaveQuizSettings = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!title.trim()) {
      setErrorMsg('Quiz title is required.');
      return;
    }
    if (!batchId) {
      setErrorMsg('Please select a batch.');
      return;
    }
    if (durationMinutes < 1 || durationMinutes > 300) {
      setErrorMsg('Duration must be between 1 and 300 minutes.');
      return;
    }

    let parsedStartsAt: string | undefined = undefined;
    if (whenMode === 'SCHEDULE') {
      if (!startsAt) {
        setErrorMsg('Please select a start date and time for the scheduled quiz.');
        return;
      }
      const d = new Date(startsAt);
      if (isNaN(d.getTime())) {
        setErrorMsg('Invalid start date/time format.');
        return;
      }
      if (d.getTime() <= Date.now()) {
        setErrorMsg('Start time must be in the future.');
        return;
      }
      parsedStartsAt = d.toISOString();
    }

    try {
      if (isReschedulingPast && reschedulePastQuiz) {
        if (selectedStudentIds.length === 0) {
          setErrorMsg('Please select at least one eligible student.');
          return;
        }
        await reschedulePastQuizMutation({
          sourceQuizId: reschedulePastQuiz.id,
          title: title.trim(),
          startsAt: parsedStartsAt!,
          durationMinutes,
          lectureId: lectureId || null,
          eligibleStudentIds: selectedStudentIds,
        }).unwrap();
        setSuccessMsg('Past quiz rescheduled for selected students!');
        setTimeout(() => onClose(), 800);
        return;
      }

      let currentId = activeQuizId;

      if (!currentId) {
        const created = await createQuizDraft({
          title: title.trim(),
          batchId,
          subGroup: subGroup || null,
          lectureId: lectureId || null,
          startsAt: parsedStartsAt,
          durationMinutes,
          shuffleQuestions,
          shuffleOptions,
          showImmediateResult,
        }).unwrap();
        currentId = created.id;
        setActiveQuizId(created.id);
      } else {
        await updateQuiz({
          id: currentId,
          title: title.trim(),
          batchId,
          subGroup: subGroup || null,
          lectureId: lectureId || null,
          startsAt: parsedStartsAt,
          durationMinutes,
          shuffleQuestions,
          shuffleOptions,
          showImmediateResult,
        }).unwrap();
      }

      if (whenMode === 'SCHEDULE') {
        const questionsCount = currentQuestions.length;
        if (questionsCount === 0) {
          setErrorMsg(
            'Cannot schedule quiz: Please add at least 1 question to the quiz.',
          );
          return;
        }
        await scheduleQuiz({
          id: currentId,
          startsAt: parsedStartsAt!,
          durationMinutes,
        }).unwrap();
        setSuccessMsg('Quiz has been scheduled successfully!');
      } else {
        if (quizDetail?.status === QuizStatus.PUBLISHED) {
          await unscheduleQuiz(currentId).unwrap();
        }
        setSuccessMsg('Quiz draft saved successfully.');
      }
    } catch (err: any) {
      setErrorMsg(err?.data?.message || err?.message || 'Failed to save quiz.');
    }
  };

  // Start Adding a Blank Question
  const handleStartAddBlankQuestion = () => {
    setAuthoringMode('CREATING');
    setEditingQuestionId(null);
    setEditingQuestionData({
      text: '',
      imageUrl: null,
      options: [
        { id: '1', text: '', imageUrl: null, isCorrect: true },
        { id: '2', text: '', imageUrl: null, isCorrect: false },
        { id: '3', text: '', imageUrl: null, isCorrect: false },
        { id: '4', text: '', imageUrl: null, isCorrect: false },
      ],
    });
    setErrorMsg(null);
  };

  // Start Editing an Existing Question
  const handleStartEditQuestion = (q: any) => {
    setAuthoringMode('EDITING');
    setEditingQuestionId(q.id);
    setEditingQuestionData({
      text: q.text,
      imageUrl: q.imageUrl || null,
      options: q.options.map((opt: any, idx: number) => ({
        id: opt.id || String(idx + 1),
        text: opt.text,
        imageUrl: opt.imageUrl || null,
        isCorrect: opt.isCorrect,
      })),
    });
    setErrorMsg(null);
  };

  // Save the Direct Question from UnifiedQuestionEditor
  const handleSaveDirectQuestion = async () => {
    if (!editingQuestionData.text.trim()) {
      setErrorMsg('Question statement cannot be empty.');
      return;
    }
    const correctCount = editingQuestionData.options.filter(
      (o) => o.isCorrect,
    ).length;
    if (correctCount !== 1) {
      setErrorMsg('Exactly one option must be marked as correct.');
      return;
    }
    if (
      editingQuestionData.options.some((o) => !o.text.trim() && !o.imageUrl)
    ) {
      setErrorMsg('Every option must have either text or an attached image.');
      return;
    }

    try {
      const qId = await ensureBackendQuiz();

      if (authoringMode === 'EDITING' && editingQuestionId) {
        await updateDirectQuestion({
          quizId: qId,
          questionId: editingQuestionId,
          text: editingQuestionData.text.trim(),
          imageUrl: editingQuestionData.imageUrl || null,
          options: editingQuestionData.options.map((o) => ({
            text: o.text.trim(),
            imageUrl: o.imageUrl || null,
            isCorrect: o.isCorrect,
          })),
        }).unwrap();
        setSuccessMsg('Question updated successfully.');
      } else {
        await addDirectQuestion({
          quizId: qId,
          text: editingQuestionData.text.trim(),
          imageUrl: editingQuestionData.imageUrl || null,
          options: editingQuestionData.options.map((o) => ({
            text: o.text.trim(),
            imageUrl: o.imageUrl || null,
            isCorrect: o.isCorrect,
          })),
        }).unwrap();
        setSuccessMsg('Question added to quiz.');
      }

      setAuthoringMode('IDLE');
      setEditingQuestionId(null);
    } catch (err: any) {
      setErrorMsg(
        err?.data?.message || err?.message || 'Failed to save question.',
      );
    }
  };

  // Remove Question
  const handleRemoveQuestion = async (qId: string) => {
    if (!window.confirm('Are you sure you want to remove this question?')) {
      return;
    }
    try {
      if (activeQuizId) {
        await removeQuizQuestion({ quizId: activeQuizId, questionId: qId }).unwrap();
      } else {
        const idx = parseInt(qId.replace('local-', ''), 10);
        setLocalDraftQuestions((prev) => prev.filter((_, i) => i !== idx));
      }
      setSuccessMsg('Question removed.');
    } catch (err: any) {
      setErrorMsg(
        err?.data?.message || err?.message || 'Failed to remove question.',
      );
    }
  };

  // Move Question Up/Down
  const handleMoveQuestion = async (index: number, direction: 'UP' | 'DOWN') => {
    const targetIdx = direction === 'UP' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= currentQuestions.length) return;

    if (activeQuizId) {
      const newOrder = currentQuestions.map((q) => q.id);
      const temp = newOrder[index];
      newOrder[index] = newOrder[targetIdx];
      newOrder[targetIdx] = temp;
      try {
        await reorderQuizQuestions({
          quizId: activeQuizId,
          questionIds: newOrder,
        }).unwrap();
      } catch (err: any) {
        setErrorMsg('Failed to reorder questions.');
      }
    } else {
      setLocalDraftQuestions((prev) => {
        const next = [...prev];
        const temp = next[index];
        next[index] = next[targetIdx];
        next[targetIdx] = temp;
        return next;
      });
    }
  };

  // Open Question Bank Modal
  const handleOpenBankModal = async () => {
    try {
      await ensureBackendQuiz();
      setIsBankModalOpen(true);
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          'Please enter a title and select a batch to save the quiz draft first.',
      );
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 md:p-6 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
        <div className="relative w-full h-full max-w-7xl max-h-[96vh] rounded-2xl bg-card border border-border shadow-2xl flex flex-col md:flex-row overflow-hidden">
          
          {/* ======================================================== */}
          {/* LEFT SIDEBAR: Quiz Controls & Configuration (360px-380px) */}
          {/* ======================================================== */}
          <div className="w-full md:w-[360px] lg:w-[380px] shrink-0 border-b md:border-b-0 md:border-r border-border bg-muted/20 flex flex-col max-h-[45vh] md:max-h-full overflow-hidden">
            
            {/* Sidebar Header */}
            <div className="p-4 sm:p-5 border-b border-border/70 bg-card/60 shrink-0">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-primary/10 text-primary">
                  <FileEdit className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-foreground">
                    {isEditing ? 'Edit Quiz' : 'Create New Quiz Draft'}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Configuration & Security Controls
                  </p>
                </div>
              </div>
            </div>

            {/* Sidebar Scrollable Settings Body */}
            <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1 text-xs">
              
              {/* Quiz Title */}
              <div className="space-y-1.5">
                <Label htmlFor="quiz-title-input" className="text-xs font-semibold">
                  Quiz Title *
                </Label>
                <Input
                  id="quiz-title-input"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Midterm Physics Quiz Unit 1"
                  className="h-9 text-xs"
                />
              </div>

              {/* Batch Selector */}
              <div className="space-y-1.5">
                <Label htmlFor="quiz-batch-select" className="text-xs font-semibold">
                  Class / Batch *
                </Label>
                <select
                  id="quiz-batch-select"
                  value={batchId}
                  onChange={(e) => setBatchId(e.target.value)}
                  disabled={Boolean(lectureId)}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="" disabled>
                    Select Batch...
                  </option>
                  {(batchesData?.items ?? []).map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} ({b.year})
                    </option>
                  ))}
                </select>
              </div>

              {/* Subgroup Selector */}
              <div className="space-y-1.5">
                <Label htmlFor="quiz-subgroup-select" className="text-xs font-semibold">
                  Subgroup
                </Label>
                <select
                  id="quiz-subgroup-select"
                  value={subGroup}
                  onChange={(e) => setSubGroup(e.target.value as SubGroup | '')}
                  disabled={Boolean(lectureId)}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">Entire Batch (All Students)</option>
                  <option value={SubGroup.G1}>G1 Group Only</option>
                  <option value={SubGroup.G2}>G2 Group Only</option>
                </select>
              </div>

              {/* Linked Lecture (optional) */}
              <div className="space-y-1.5">
                <Label htmlFor="quiz-lecture-select" className="text-xs font-semibold">
                  Link with Today's Lecture (Optional)
                </Label>
                <select
                  id="quiz-lecture-select"
                  value={lectureId}
                  onChange={(e) => handleLectureChange(e.target.value)}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">None (Independent Quiz)</option>
                  {(todayLectures ?? []).map((l) => (
                    <option key={l.id} value={l.id}>
                      Period {l.periodNumber}: {l.subjectCode} ({l.batchCode}
                      {l.subGroupKey && l.subGroupKey !== 'ALL'
                        ? ` - ${l.subGroupKey}`
                        : ''}
                      )
                    </option>
                  ))}
                </select>
              </div>

              {/* When Mode: Draft vs Schedule */}
              <div className="space-y-2 pt-2 border-t border-border/60">
                <Label className="text-xs font-semibold">Schedule Status</Label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setWhenMode('DRAFT')}
                    className={`py-2 px-3 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 transition-all ${
                      whenMode === 'DRAFT'
                        ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                        : 'bg-background hover:bg-muted text-muted-foreground border-border'
                    }`}
                  >
                    <FileEdit className="w-3.5 h-3.5" />
                    <span>Save as Draft</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setWhenMode('SCHEDULE')}
                    className={`py-2 px-3 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 transition-all ${
                      whenMode === 'SCHEDULE'
                        ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                        : 'bg-background hover:bg-muted text-muted-foreground border-border'
                    }`}
                  >
                    <CalendarCheck className="w-3.5 h-3.5" />
                    <span>Schedule Online</span>
                  </button>
                </div>
              </div>

              {/* Start Time & Duration */}
              {whenMode === 'SCHEDULE' && (
                <div className="space-y-1.5 animate-in fade-in duration-150">
                  <Label htmlFor="quiz-starts-at" className="text-xs font-semibold">
                    Go Online At *
                  </Label>
                  <Input
                    id="quiz-starts-at"
                    type="datetime-local"
                    value={startsAt}
                    onChange={(e) => setStartsAt(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="quiz-duration" className="text-xs font-semibold">
                  Duration (Minutes) *
                </Label>
                <Input
                  id="quiz-duration"
                  type="number"
                  min={1}
                  max={300}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(parseInt(e.target.value, 10) || 1)}
                  className="h-9 text-xs"
                />
              </div>

              {/* CONFIGURATION CHECKBOXES */}
              <div className="space-y-2.5 pt-3 border-t border-border/60">
                <div className="flex items-center gap-1.5 font-semibold text-foreground">
                  <Shuffle className="w-3.5 h-3.5 text-primary" />
                  <span>Randomization & Result Settings</span>
                </div>

                {/* Checkbox 1: Shuffle Questions */}
                <label className="flex items-start gap-2.5 p-2 rounded-lg border border-border/80 bg-background/60 cursor-pointer hover:bg-muted/40 transition-colors">
                  <input
                    type="checkbox"
                    checked={shuffleQuestions}
                    onChange={(e) => setShuffleQuestions(e.target.checked)}
                    className="accent-primary mt-0.5 h-4 w-4 rounded"
                  />
                  <div className="flex flex-col">
                    <span className="font-semibold text-foreground">
                      Shuffle Questions
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      Presents questions in random order for each student attempt
                    </span>
                  </div>
                </label>

                {/* Checkbox 2: Shuffle Options */}
                <label className="flex items-start gap-2.5 p-2 rounded-lg border border-border/80 bg-background/60 cursor-pointer hover:bg-muted/40 transition-colors">
                  <input
                    type="checkbox"
                    checked={shuffleOptions}
                    onChange={(e) => setShuffleOptions(e.target.checked)}
                    className="accent-primary mt-0.5 h-4 w-4 rounded"
                  />
                  <div className="flex flex-col">
                    <span className="font-semibold text-foreground">
                      Shuffle Options
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      Randomizes A, B, C, D order for each question per student
                    </span>
                  </div>
                </label>

                {/* Checkbox 3: Show Immediate Result */}
                <label className="flex items-start gap-2.5 p-2 rounded-lg border border-border/80 bg-background/60 cursor-pointer hover:bg-muted/40 transition-colors">
                  <input
                    type="checkbox"
                    checked={showImmediateResult}
                    onChange={(e) => setShowImmediateResult(e.target.checked)}
                    className="accent-primary mt-0.5 h-4 w-4 rounded"
                  />
                  <div className="flex flex-col">
                    <span className="font-semibold text-foreground">
                      Show Result Upon Submission
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      Allows students to see their score immediately on submission
                    </span>
                  </div>
                </label>
              </div>

              {/* SECURITY & POLICY CALLOUT */}
              <div className="p-3 rounded-xl border border-primary/20 bg-primary/5 text-foreground space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-primary text-[11px] uppercase tracking-wider">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Answer Key Protection Policy</span>
                </div>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  Per security protocol, students see their score and attempt summary upon submission.
                  Correct answer keys remain confidential to prevent leakage.
                </p>
              </div>
            </div>

            {/* Sidebar Bottom Save Buttons */}
            <div className="p-4 border-t border-border bg-card/80 shrink-0 flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="flex-1"
                onClick={onClose}
              >
                Close
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={isSaving}
                onClick={handleSaveQuizSettings}
                className="flex-1 gap-1.5"
              >
                {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {isReschedulingPast
                    ? 'Reschedule Quiz'
                    : whenMode === 'SCHEDULE'
                    ? 'Schedule Quiz'
                    : 'Save Draft'}
                </span>
              </Button>
            </div>
          </div>

          {/* ======================================================== */}
          {/* RIGHT MAIN AREA: Question Cards, Inline Editor, Actions  */}
          {/* ======================================================== */}
          <div className="flex-1 flex flex-col bg-background/50 overflow-hidden">
            
            {/* Right Header Bar */}
            <div className="flex items-center justify-between border-b border-border px-5 py-3.5 bg-card/60 shrink-0">
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-sm text-foreground">
                    Questions in Quiz
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-primary/10 text-primary">
                    {currentQuestions.length}
                  </span>
                </div>
                {activeQuizId && (
                  <span className="text-xs text-muted-foreground hidden sm:inline">
                    • ID: {activeQuizId.slice(0, 8)}...
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Messages */}
            {errorMsg && (
              <div className="p-4 pb-0 shrink-0">
                <Alert variant="destructive" className="py-2.5">
                  <AlertCircle className="w-4 h-4" />
                  <AlertDescription className="text-xs">{errorMsg}</AlertDescription>
                </Alert>
              </div>
            )}
            {successMsg && (
              <div className="p-4 pb-0 shrink-0">
                <Alert className="py-2.5 border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <AlertDescription className="text-xs font-medium">
                    {successMsg}
                  </AlertDescription>
                </Alert>
              </div>
            )}

            {/* Scrollable Questions Area */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
              {isReschedulingPast && (
                <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="p-1.5 rounded-lg bg-primary/10 text-primary">
                        <Users className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-foreground">
                          Eligible Students ({selectedStudentIds.length} selected)
                        </h3>
                        <p className="text-[11px] text-muted-foreground">
                          Students who did not attempt the original quiz are pre-selected. You can check or uncheck any student.
                        </p>
                      </div>
                    </div>
                    {pastQuizResults?.attempts && (
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 text-[11px]"
                          onClick={() =>
                            setSelectedStudentIds(
                              pastQuizResults.attempts
                                .filter((a) => a.status === 'NOT_ATTEMPTED')
                                .map((a) => a.studentId),
                            )
                          }
                        >
                          Absent Only
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 text-[11px]"
                          onClick={() =>
                            setSelectedStudentIds(
                              pastQuizResults.attempts.map((a) => a.studentId),
                            )
                          }
                        >
                          Select All
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 text-[11px]"
                          onClick={() => setSelectedStudentIds([])}
                        >
                          Clear
                        </Button>
                      </div>
                    )}
                  </div>

                  {isLoadingPastResults ? (
                    <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Loading class student list...</span>
                    </div>
                  ) : (
                    <div className="max-h-56 overflow-y-auto divide-y divide-border/60 border rounded-xl">
                      {(pastQuizResults?.attempts || []).map((att) => {
                        const checked = selectedStudentIds.includes(att.studentId);
                        return (
                          <label
                            key={att.studentId}
                            className="flex items-center justify-between px-3 py-2 text-xs hover:bg-muted/40 cursor-pointer"
                          >
                            <div className="flex items-center gap-2.5">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedStudentIds((prev) => [
                                      ...prev,
                                      att.studentId,
                                    ]);
                                  } else {
                                    setSelectedStudentIds((prev) =>
                                      prev.filter((id) => id !== att.studentId),
                                    );
                                  }
                                }}
                                className="rounded border-border text-primary focus:ring-primary"
                              />
                              <div>
                                <span className="font-medium text-foreground">
                                  {att.studentName}
                                </span>
                                <span className="text-muted-foreground font-mono ml-2 text-[11px]">
                                  {att.admissionNumber}
                                </span>
                              </div>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                att.status === 'NOT_ATTEMPTED'
                                  ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                                  : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              {att.status === 'NOT_ATTEMPTED'
                                ? 'Not Attempted'
                                : att.status === 'TIMED_OUT'
                                ? 'Timed Out'
                                : 'Attempted'}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* If Currently in Unified Authoring Mode (Creating or Editing Question) */}
              {authoringMode !== 'IDLE' ? (
                <div className="animate-in fade-in-50 duration-200">
                  <div className="flex items-center justify-between mb-3 pb-2 border-b border-border/80">
                    <div className="flex items-center gap-2">
                      <div className="p-1.5 rounded-lg bg-primary/10 text-primary">
                        <Sparkles className="w-4 h-4" />
                      </div>
                      <h3 className="text-sm font-bold text-foreground">
                        {authoringMode === 'EDITING'
                          ? 'Edit Question'
                          : 'Add Blank Question Directly to Quiz'}
                      </h3>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setAuthoringMode('IDLE')}
                    >
                      Cancel Editing
                    </Button>
                  </div>

                  <UnifiedQuestionEditor
                    value={editingQuestionData}
                    onChange={setEditingQuestionData}
                    onSave={handleSaveDirectQuestion}
                    onCancel={() => setAuthoringMode('IDLE')}
                    isSaving={isSaving}
                    saveLabel={
                      authoringMode === 'EDITING'
                        ? 'Update Question'
                        : 'Save Question to Quiz'
                    }
                  />
                </div>
              ) : (
                /* Displaying List of Existing Questions in the Quiz */
                <>
                  {currentQuestions.length === 0 ? (
                    <div className="flex flex-col items-center justify-center p-8 sm:p-12 text-center rounded-2xl border-2 border-dashed border-border/80 bg-card/40 my-4">
                      <div className="p-4 rounded-2xl bg-primary/10 text-primary mb-3">
                        <BookOpen className="w-8 h-8" />
                      </div>
                      <h4 className="text-base font-bold text-foreground mb-1">
                        No Questions Added Yet
                      </h4>
                      <p className="text-xs text-muted-foreground max-w-sm mb-6">
                        Start building your quiz by typing a blank question directly or importing ready-made questions from the question bank.
                      </p>
                      
                      {/* Empty State Quick Actions */}
                      <div className="flex flex-wrap items-center justify-center gap-3">
                        <Button
                          type="button"
                          onClick={handleStartAddBlankQuestion}
                          className="gap-2 shadow-sm"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Add a Blank Question</span>
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={handleOpenBankModal}
                          className="gap-2 border-primary/30 text-primary hover:bg-primary/10"
                        >
                          <BookOpen className="w-4 h-4" />
                          <span>Select from Question Bank</span>
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {currentQuestions.map((q, qIdx) => (
                        <div
                          key={q.id}
                          className="rounded-xl border border-border bg-card p-4 sm:p-5 shadow-xs transition-all hover:border-border/80"
                        >
                          {/* Question Card Header */}
                          <div className="flex items-start justify-between gap-3 pb-3 border-b border-border/60">
                            <div className="flex items-center gap-2.5">
                              <span className="flex items-center justify-center h-7 w-7 rounded-lg bg-primary/15 text-primary font-bold text-xs">
                                Q{qIdx + 1}
                              </span>
                              <span className="text-xs font-semibold text-muted-foreground">
                                {q.options.length} Options
                              </span>
                            </div>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={qIdx === 0}
                                onClick={() => handleMoveQuestion(qIdx, 'UP')}
                                className="p-1 rounded-md text-muted-foreground hover:text-foreground disabled:opacity-30 transition-colors"
                                title="Move up"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={qIdx === currentQuestions.length - 1}
                                onClick={() => handleMoveQuestion(qIdx, 'DOWN')}
                                className="p-1 rounded-md text-muted-foreground hover:text-foreground disabled:opacity-30 transition-colors"
                                title="Move down"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleStartEditQuestion(q)}
                                className="p-1.5 rounded-md text-primary hover:bg-primary/10 transition-colors ml-1"
                                title="Edit question"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveQuestion(q.id)}
                                className="p-1.5 rounded-md text-destructive hover:bg-destructive/10 transition-colors"
                                title="Delete question"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          {/* Question Statement Text */}
                          <div className="py-3 text-sm text-foreground font-medium leading-relaxed">
                            <MathText content={q.text} />
                          </div>

                          {/* Question Image if present */}
                          {q.imageUrl && (
                            <div className="pb-3">
                              <img
                                src={q.imageUrl}
                                alt={`Question ${qIdx + 1} illustration`}
                                className="h-28 max-w-full object-contain rounded-lg border border-border bg-muted/20 p-1"
                              />
                            </div>
                          )}

                          {/* Options Grid */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                            {q.options.map((opt: any, optIdx: number) => {
                              const letter = ['A', 'B', 'C', 'D'][optIdx] || String(optIdx + 1);
                              const isCorrect = Boolean(opt.isCorrect);

                              return (
                                <div
                                  key={opt.id || optIdx}
                                  className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-xs transition-all ${
                                    isCorrect
                                      ? 'border-emerald-500/60 bg-emerald-500/10 text-emerald-950 dark:text-emerald-200'
                                      : 'border-border/70 bg-background/60 text-foreground/90'
                                  }`}
                                >
                                  <span
                                    className={`flex items-center justify-center h-5 w-5 rounded-md font-bold text-[11px] shrink-0 mt-0.5 ${
                                      isCorrect
                                        ? 'bg-emerald-600 text-white'
                                        : 'bg-muted text-muted-foreground'
                                    }`}
                                  >
                                    {letter}
                                  </span>
                                  <div className="flex-1 min-w-0">
                                    <div className="leading-snug">
                                      <MathText content={opt.text} />
                                    </div>
                                    {opt.imageUrl && (
                                      <img
                                        src={opt.imageUrl}
                                        alt={`Option ${letter}`}
                                        className="mt-1.5 h-12 w-12 object-cover rounded border border-border"
                                      />
                                    )}
                                  </div>
                                  {isCorrect && (
                                    <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                                      ✓ Correct
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* ======================================================== */}
                  {/* PERSISTENT ACTION BUTTONS: Never Go Away!                 */}
                  {/* "Add Blank Question" and "Select from Question Bank"     */}
                  {/* ======================================================== */}
                  <div className="pt-4 border-t border-border/80">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Button
                        type="button"
                        onClick={handleStartAddBlankQuestion}
                        className="h-11 gap-2 bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm"
                      >
                        <Plus className="w-4 h-4" />
                        <span className="font-semibold">Add a Blank Question</span>
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleOpenBankModal}
                        className="h-11 gap-2 border-primary/40 text-primary hover:bg-primary/10 shadow-2xs font-semibold"
                      >
                        <BookOpen className="w-4 h-4" />
                        <span>Select Questions from Question Bank</span>
                      </Button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Sub-modal: Select Questions from Question Bank */}
      {isBankModalOpen && activeQuizId && (
        <AddQuestionsFromBankModal
          isOpen={isBankModalOpen}
          onClose={() => setIsBankModalOpen(false)}
          quizId={activeQuizId}
          quizTitle={title || 'Quiz'}
          existingQuestionsCount={currentQuestions.length}
          existingBankQuestionIds={currentQuestions
            .map((q) => q.bankQuestionId)
            .filter((id): id is string => Boolean(id))}
          onQuestionsAdded={() => {
            setIsBankModalOpen(false);
            refetchQuizDetail();
            setSuccessMsg('Questions successfully imported from Question Bank.');
          }}
        />
      )}
    </>
  );
}
