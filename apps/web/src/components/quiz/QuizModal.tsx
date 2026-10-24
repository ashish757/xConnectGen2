import * as React from 'react';
import {
  useCreateQuizDraftMutation,
  useUpdateQuizMutation,
  useListCatalogBatchesQuery,
  useGetTeacherLecturesTodayQuery,
} from '../../api/apiSlice';
import { SubGroup, type QuizSummary } from '@xconnect/contracts';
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
} from 'lucide-react';

interface QuizModalProps {
  isOpen: boolean;
  onClose: () => void;
  quiz?: QuizSummary | null;
}

export function QuizModal({ isOpen, onClose, quiz }: QuizModalProps) {
  const isEditing = Boolean(quiz);

  const [title, setTitle] = React.useState('');
  const [batchId, setBatchId] = React.useState('');
  const [subGroup, setSubGroup] = React.useState<SubGroup | ''>('');
  const [startsAt, setStartsAt] = React.useState('');
  const [durationMinutes, setDurationMinutes] = React.useState(30);
  const [lectureId, setLectureId] = React.useState<string>('');
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const { data: batchesData, isLoading: isLoadingBatches } =
    useListCatalogBatchesQuery({ pageSize: 100 });
  const { data: todayLectures } = useGetTeacherLecturesTodayQuery();

  const [createQuizDraft, { isLoading: isCreating }] = useCreateQuizDraftMutation();
  const [updateQuiz, { isLoading: isUpdating }] = useUpdateQuizMutation();

  const isSaving = isCreating || isUpdating;

  // Convert Date to datetime-local string (YYYY-MM-DDTHH:mm)
  const toDateTimeLocal = (isoString?: string) => {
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
      setStartsAt(toDateTimeLocal(quiz.startsAt));
      setDurationMinutes(quiz.durationMinutes);
      setLectureId(quiz.lectureId || '');
    } else {
      setTitle('');
      setBatchId(batchesData?.items?.[0]?.id || '');
      setSubGroup('');
      setStartsAt(toDateTimeLocal());
      setDurationMinutes(30);
      setLectureId('');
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

  const handleSubmit = async (e: React.FormEvent) => {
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
    if (isNaN(startDate.getTime()) || startDate.getTime() <= Date.now()) {
      setErrorMsg('Start time must be a valid future date and time.');
      return;
    }

    if (durationMinutes < 1 || durationMinutes > 300) {
      setErrorMsg('Duration must be between 1 and 300 minutes.');
      return;
    }

    try {
      const isoStartsAt = startDate.toISOString();
      const subGroupValue = subGroup ? (subGroup as SubGroup) : null;
      const lectureIdValue = lectureId ? lectureId : null;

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
        await createQuizDraft({
          title: title.trim(),
          batchId,
          subGroup: subGroupValue,
          startsAt: isoStartsAt,
          durationMinutes,
          lectureId: lectureIdValue,
        }).unwrap();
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-lg bg-card border rounded-2xl shadow-2xl p-6 sm:p-8 space-y-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-4 border-b">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-foreground">
              {isEditing ? 'Edit Quiz' : 'Create New Quiz Draft'}
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {isEditing
                ? 'Update quiz details and scheduling'
                : 'Set up quiz parameters before adding questions'}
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

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="quiz-title" className="text-sm font-medium">
              Quiz Title <span className="text-destructive">*</span>
            </Label>
            <Input
              id="quiz-title"
              placeholder="e.g. CS101 Midterm Examination"
              value={title}
              maxLength={200}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
            <div className="text-right text-[11px] text-muted-foreground">
              {title.length}/200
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="quiz-startsAt" className="text-sm font-medium flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-muted-foreground" />
                Start Time <span className="text-destructive">*</span>
              </Label>
              <Input
                id="quiz-startsAt"
                type="datetime-local"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="quiz-duration" className="text-sm font-medium flex items-center gap-1.5">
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
                required
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isSaving}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSaving} className="min-w-28">
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Saving...
                </>
              ) : isEditing ? (
                'Save Changes'
              ) : (
                'Create Draft'
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
