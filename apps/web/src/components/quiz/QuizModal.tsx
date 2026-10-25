import * as React from 'react';
import {
  useCreateQuizDraftMutation,
  useUpdateQuizMutation,
  useScheduleQuizMutation,
  useUnscheduleQuizMutation,
  useListCatalogBatchesQuery,
  useGetTeacherLecturesTodayQuery,
} from '../../api/apiSlice';
import { SubGroup, QuizStatus, type QuizSummary } from '@xconnect/contracts';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Alert, AlertDescription } from '../ui/alert';
import {
  X,
  Calendar,
  Clock,
  Layers,
  Users,
  AlertCircle,
  Loader2,
  BookOpen,
  Info,
  CalendarCheck,
  FileEdit,
} from 'lucide-react';

interface QuizModalProps {
  isOpen: boolean;
  onClose: () => void;
  quiz?: QuizSummary | null;
  onOpenQuestions?: (quizId: string) => void;
}

export function QuizModal({ isOpen, onClose, quiz, onOpenQuestions }: QuizModalProps) {
  const isEditing = Boolean(quiz);

  const [title, setTitle] = React.useState('');
  const [batchId, setBatchId] = React.useState('');
  const [subGroup, setSubGroup] = React.useState<SubGroup | ''>('');
  const [whenMode, setWhenMode] = React.useState<'DRAFT' | 'SCHEDULE'>('DRAFT');
  const [startsAt, setStartsAt] = React.useState('');
  const [durationMinutes, setDurationMinutes] = React.useState(30);
  const [lectureId, setLectureId] = React.useState<string>('');
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const { data: batchesData, isLoading: isLoadingBatches } =
    useListCatalogBatchesQuery({ pageSize: 100 });
  const { data: todayLectures } = useGetTeacherLecturesTodayQuery();

  const [createQuizDraft, { isLoading: isCreating }] = useCreateQuizDraftMutation();
  const [updateQuiz, { isLoading: isUpdating }] = useUpdateQuizMutation();
  const [scheduleQuiz, { isLoading: isScheduling }] = useScheduleQuizMutation();
  const [unscheduleQuiz, { isLoading: isUnscheduling }] = useUnscheduleQuizMutation();

  const isSaving = isCreating || isUpdating || isScheduling || isUnscheduling;

  // Convert Date to datetime-local string (YYYY-MM-DDTHH:mm)
  const toDateTimeLocal = (isoString?: string | null) => {
    if (!isoString) {
      // Default to 1 hour in the future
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

  React.useEffect(() => {
    if (quiz) {
      setTitle(quiz.title);
      setBatchId(quiz.batchId);
      setSubGroup(quiz.subGroup || '');
      setLectureId(quiz.lectureId || '');
      setDurationMinutes(quiz.durationMinutes || 30);
      if (quiz.startsAt) {
        setStartsAt(toDateTimeLocal(quiz.startsAt));
      } else {
        setStartsAt(toDateTimeLocal());
      }
      setWhenMode(quiz.status === QuizStatus.PUBLISHED || quiz.startsAt ? 'SCHEDULE' : 'DRAFT');
    } else {
      setTitle('');
      setBatchId(batchesData?.items?.[0]?.id || '');
      setSubGroup('');
      setStartsAt(toDateTimeLocal());
      setDurationMinutes(30);
      setLectureId('');
      setWhenMode('DRAFT');
    }
    setErrorMsg(null);
  }, [quiz, isOpen, batchesData]);

  if (!isOpen) return null;

  const handleLectureChange = (selectedLectureId: string) => {
    setLectureId(selectedLectureId);
    if (selectedLectureId && Array.isArray(todayLectures)) {
      const selected = todayLectures.find((l) => l.id === selectedLectureId);
      if (selected) {
        setBatchId(selected.batchId);
        if (selected.subGroupKey) {
          setSubGroup(selected.subGroupKey as SubGroup);
        } else {
          setSubGroup('');
        }
      }
    }
  };

  const handleSaveDraft = async () => {
    setErrorMsg(null);

    if (!title.trim()) {
      setErrorMsg('Quiz title is required.');
      return;
    }

    if (!batchId) {
      setErrorMsg('Please select a student batch.');
      return;
    }

    try {
      const subGroupValue = subGroup ? (subGroup as SubGroup) : null;
      const lectureIdValue = lectureId ? lectureId : null;
      const isoStartsAt = whenMode === 'SCHEDULE' && startsAt ? new Date(startsAt).toISOString() : undefined;
      const durationValue = whenMode === 'SCHEDULE' ? durationMinutes : undefined;

      if (isEditing && quiz) {
        // If it was published and we are in draft mode, return to draft
        if (quiz.status === QuizStatus.PUBLISHED && whenMode === 'DRAFT') {
          await unscheduleQuiz(quiz.id).unwrap();
        }

        await updateQuiz({
          id: quiz.id,
          title: title.trim(),
          batchId,
          subGroup: subGroupValue,
          startsAt: isoStartsAt,
          durationMinutes: durationValue,
          lectureId: lectureIdValue,
        }).unwrap();
      } else {
        const created = await createQuizDraft({
          title: title.trim(),
          batchId,
          subGroup: subGroupValue,
          startsAt: isoStartsAt,
          durationMinutes: durationValue,
          lectureId: lectureIdValue,
        }).unwrap();

        if (onOpenQuestions && created.id) {
          onClose();
          onOpenQuestions(created.id);
          return;
        }
      }

      onClose();
    } catch (err: any) {
      const msg =
        err?.data?.message ||
        err?.message ||
        'Failed to save quiz. Please verify the details.';
      setErrorMsg(msg);
    }
  };

  const handleScheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!title.trim()) {
      setErrorMsg('Quiz title is required.');
      return;
    }

    if (!batchId) {
      setErrorMsg('Please select a student batch.');
      return;
    }

    const startDate = new Date(startsAt);
    if (isNaN(startDate.getTime())) {
      setErrorMsg('Please enter a valid start date and time.');
      return;
    }

    const minLeadTimeMs = 2 * 60 * 1000;
    if (startDate.getTime() < Date.now() + minLeadTimeMs) {
      setErrorMsg('Quiz start time must be at least 2 minutes in the future.');
      return;
    }

    if (durationMinutes < 1 || durationMinutes > 300) {
      setErrorMsg('Duration must be between 1 and 300 minutes.');
      return;
    }

    const isoStartsAt = startDate.toISOString();
    const subGroupValue = subGroup ? (subGroup as SubGroup) : null;
    const lectureIdValue = lectureId ? lectureId : null;

    try {
      let targetQuizId = quiz?.id;

      if (isEditing && quiz) {
        await updateQuiz({
          id: quiz.id,
          title: title.trim(),
          batchId,
          subGroup: subGroupValue,
          startsAt: isoStartsAt,
          durationMinutes,
          lectureId: lectureIdValue,
        }).unwrap();
      } else {
        const created = await createQuizDraft({
          title: title.trim(),
          batchId,
          subGroup: subGroupValue,
          startsAt: isoStartsAt,
          durationMinutes,
          lectureId: lectureIdValue,
        }).unwrap();
        targetQuizId = created.id;
      }

      // Schedule quiz if it has at least 1 question
      const questionCount = quiz?.questionCount || 0;
      if (questionCount >= 1 && targetQuizId) {
        await scheduleQuiz({
          id: targetQuizId,
          startsAt: isoStartsAt,
          durationMinutes,
        }).unwrap();
      }

      onClose();
    } catch (err: any) {
      const msg =
        err?.data?.message ||
        err?.message ||
        'Failed to schedule quiz. Please verify the details.';
      setErrorMsg(msg);
    }
  };

  const questionCount = quiz?.questionCount || 0;
  const canDirectlySchedule = isEditing && questionCount >= 1;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-lg bg-card border rounded-2xl shadow-2xl p-6 sm:p-8 space-y-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-4 border-b">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
              {isEditing ? 'Edit Quiz' : 'Create New Quiz Draft'}
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {isEditing
                ? 'Update quiz details, batch assignment, and schedule timing'
                : 'Configure basic details and schedule or save as draft'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-full p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <Alert variant="destructive" className="py-2.5">
            <AlertCircle className="w-4 h-4" />
            <AlertDescription className="text-xs">{errorMsg}</AlertDescription>
          </Alert>
        )}

        <form onSubmit={handleScheduleSubmit} className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="quiz-title" className="text-sm font-medium">
              Quiz Title <span className="text-destructive">*</span>
            </Label>
            <Input
              id="quiz-title"
              placeholder="e.g. CS101 Unit 2 Assessment"
              value={title}
              maxLength={200}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
            <div className="text-right text-[11px] text-muted-foreground">
              {title.length}/200
            </div>
          </div>

          {/* Target Batch & Subgroup */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="quiz-batch" className="text-sm font-medium flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-muted-foreground" />
                Target Batch <span className="text-destructive">*</span>
              </Label>
              <select
                id="quiz-batch"
                value={batchId}
                onChange={(e) => setBatchId(e.target.value)}
                disabled={isLoadingBatches}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
                required
              >
                <option value="" disabled>
                  {isLoadingBatches ? 'Loading batches...' : 'Select batch'}
                </option>
                {batchesData?.items?.map((b) => (
                  <option key={b.id} value={b.id}>
                    {(b.branch?.code || b.department?.code) ? `${b.branch?.code || b.department?.code} • ` : ''}{b.code} ({b.year})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="quiz-subgroup" className="text-sm font-medium flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-muted-foreground" />
                Sub-Group (Optional)
              </Label>
              <select
                id="quiz-subgroup"
                value={subGroup}
                onChange={(e) => setSubGroup(e.target.value as SubGroup | '')}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
              >
                <option value="">Entire Batch (All)</option>
                <option value={SubGroup.G1}>Group 1 (G1)</option>
                <option value={SubGroup.G2}>Group 2 (G2)</option>
              </select>
            </div>
          </div>

          {/* Optional Lecture Link Selector */}
          <div className="space-y-2">
            <Label htmlFor="quiz-lecture" className="text-sm font-medium flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-muted-foreground" />
              Link to Lecture Session (Optional)
            </Label>
            <select
              id="quiz-lecture"
              value={lectureId}
              onChange={(e) => handleLectureChange(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
            >
              <option value="">None (Standalone Quiz - No attendance rule)</option>
              {Array.isArray(todayLectures) && todayLectures.map((lec) => (
                <option key={lec.id} value={lec.id}>
                  P{lec.periodNumber}: {lec.subjectCode} - {lec.batchCode}
                  {lec.subGroupKey ? ` (${lec.subGroupKey})` : ''} [{lec.room || 'TBA'}]
                </option>
              ))}
            </select>
            {lectureId ? (
              <div className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-800 dark:text-amber-200 text-xs">
                <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <span>
                  <strong>Attendance Rule Active:</strong> Students marked <em>Absent</em> or <em>Leave</em> in this lecture will have their quiz score voided upon attendance submission or lock.
                </span>
              </div>
            ) : (
              <p className="text-[11px] text-muted-foreground">
                Select today's lecture to auto-fill the batch and enforce attendance requirements.
              </p>
            )}
          </div>

          {/* When Section: Draft vs Schedule */}
          <div className="space-y-3 p-4 rounded-xl border bg-muted/30">
            <div className="flex items-center justify-between">
              <Label className="text-sm font-semibold flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-primary" />
                When will this quiz run?
              </Label>
              <div className="inline-flex rounded-lg border bg-background p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setWhenMode('DRAFT')}
                  className={`px-3 py-1 rounded-md font-medium transition-colors ${
                    whenMode === 'DRAFT'
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Draft
                </button>
                <button
                  type="button"
                  onClick={() => setWhenMode('SCHEDULE')}
                  className={`px-3 py-1 rounded-md font-medium transition-colors ${
                    whenMode === 'SCHEDULE'
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Schedule (IST)
                </button>
              </div>
            </div>

            {whenMode === 'DRAFT' ? (
              <p className="text-xs text-muted-foreground leading-relaxed">
                Draft mode keeps the quiz safely in preparation. No start date or duration is required right now. You can add questions from the question bank and schedule it whenever you are ready.
              </p>
            ) : (
              <div className="space-y-4 pt-1">
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Set the start time in Indian Standard Time (IST) and test duration. The quiz will automatically open for enrolled students at the scheduled time.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="quiz-startsAt" className="text-xs font-medium flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
                      Start Time (IST) <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="quiz-startsAt"
                      type="datetime-local"
                      value={startsAt}
                      onChange={(e) => setStartsAt(e.target.value)}
                      required={whenMode === 'SCHEDULE'}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="quiz-duration" className="text-xs font-medium flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-muted-foreground" />
                      Duration (Minutes) <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="quiz-duration"
                      type="number"
                      min={1}
                      max={300}
                      value={durationMinutes}
                      onChange={(e) => setDurationMinutes(parseInt(e.target.value, 10) || 1)}
                      required={whenMode === 'SCHEDULE'}
                    />
                  </div>
                </div>

                {!canDirectlySchedule && (
                  <div className="flex items-start gap-2 p-2.5 rounded-lg bg-blue-500/10 border border-blue-500/20 text-blue-800 dark:text-blue-200 text-xs">
                    <Info className="w-4 h-4 shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
                    <span>
                      A quiz must have at least one question before it can be scheduled. Saving will create the draft and timing so you can add questions next.
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-end gap-3 pt-4 border-t">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isSaving}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>

            {whenMode === 'DRAFT' ? (
              <Button
                type="button"
                onClick={handleSaveDraft}
                disabled={isSaving}
                className="w-full sm:w-auto min-w-32 gap-1.5 font-semibold"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <FileEdit className="w-4 h-4" />
                    Save Draft
                  </>
                )}
              </Button>
            ) : canDirectlySchedule ? (
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleSaveDraft}
                  disabled={isSaving}
                  className="w-full sm:w-auto"
                >
                  Save as Draft
                </Button>
                <Button
                  type="submit"
                  disabled={isSaving}
                  className="w-full sm:w-auto min-w-36 gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Scheduling...
                    </>
                  ) : (
                    <>
                      <CalendarCheck className="w-4 h-4" />
                      Schedule Quiz
                    </>
                  )}
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                onClick={handleSaveDraft}
                disabled={isSaving}
                className="w-full sm:w-auto min-w-36 gap-1.5 font-semibold"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Layers className="w-4 h-4" />
                    Save Draft & Add Questions
                  </>
                )}
              </Button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
