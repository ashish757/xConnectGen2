import * as React from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  apiSlice,
  useGetTeacherLectureRosterQuery,
  useGetTeacherLecturesTodayQuery,
  useMarkTeacherAttendanceMutation,
  useEditTeacherAttendanceMutation,
  AttendanceRecordStatus,
  AttendanceState,
} from '../api/apiSlice';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { Alert, AlertDescription } from '../components/ui/alert';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  AlertTriangle,
  AlertCircle,
  Lock,
  Save,
  RotateCcw,
  Sparkles,
  Loader2,
  Calendar,
  GraduationCap,
  MapPin,
  Copy,
} from 'lucide-react';

export function AttendanceMarkingPage() {
  const { lectureId } = useParams<{ lectureId: string }>();
  const navigate = useNavigate();

  const {
    data: rosterData,
    isLoading,
    isError,
    error,
    refetch,
  } = useGetTeacherLectureRosterQuery(lectureId || '', {
    skip: !lectureId,
  });

  const [markAttendance, { isLoading: isMarking }] = useMarkTeacherAttendanceMutation();
  const [editAttendance, { isLoading: isEditing }] = useEditTeacherAttendanceMutation();

  const { data: todayLectures } = useGetTeacherLecturesTodayQuery();
  const [fetchRoster, { isLoading: isCopyingLecture }] =
    apiSlice.endpoints.getTeacherLectureRoster.useLazyQuery();

  const isSaving = isMarking || isEditing;

  // Local state for attendance records: studentId -> AttendanceRecordStatus
  const [statusMap, setStatusMap] = React.useState<Record<string, AttendanceRecordStatus>>({});
  const [focusedIndex, setFocusedIndex] = React.useState<number>(0);
  const [editReason, setEditReason] = React.useState<string>('');
  const [hasUnsavedChanges, setHasUnsavedChanges] = React.useState<boolean>(false);
  const [showConfirmModal, setShowConfirmModal] = React.useState<boolean>(false);
  const [versionMismatchError, setVersionMismatchError] = React.useState<boolean>(false);
  const [saveErrorMessage, setSaveErrorMessage] = React.useState<string | null>(null);
  const [saveSuccessMessage, setSaveSuccessMessage] = React.useState<string | null>(null);

  const rosterTableRef = React.useRef<HTMLDivElement>(null);

  // Initialize or synchronize records from existing session or roster
  React.useEffect(() => {
    if (rosterData?.roster) {
      const initialMap: Record<string, AttendanceRecordStatus> = {};
      for (const student of rosterData.roster) {
        if (student.status) {
          initialMap[student.id] = student.status;
        }
      }
      setStatusMap(initialMap);
      setHasUnsavedChanges(false);
      setVersionMismatchError(false);
    }
  }, [rosterData]);

  // Unsaved changes browser guard
  React.useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  const lecture = rosterData?.lecture;
  const roster = rosterData?.roster || [];
  const session = rosterData?.session;

  const isLocked =
    lecture?.attendanceState === AttendanceState.LOCKED ||
    (session?.editableUntil ? new Date() > new Date(session.editableUntil) : false);

  const isAlreadyMarked = Boolean(session);

  // Summary counts
  const totalStudents = roster.length;
  const presentCount = roster.filter((s) => statusMap[s.id] === AttendanceRecordStatus.PRESENT).length;
  const absentCount = roster.filter((s) => statusMap[s.id] === AttendanceRecordStatus.ABSENT).length;
  const leaveCount = roster.filter((s) => statusMap[s.id] === AttendanceRecordStatus.LEAVE).length;
  const exemptCount = roster.filter((s) => statusMap[s.id] === AttendanceRecordStatus.EXEMPT).length;
  const markedCount = presentCount + absentCount + leaveCount + exemptCount;
  const unmarkedCount = totalStudents - markedCount;
  const attendancePercentage = totalStudents > 0 ? Math.round((presentCount / totalStudents) * 100) : 0;

  // Single student status change
  const setStudentStatus = (studentId: string, status: AttendanceRecordStatus) => {
    if (isLocked) return;
    setStatusMap((prev) => ({
      ...prev,
      [studentId]: status,
    }));
    setHasUnsavedChanges(true);
    setSaveErrorMessage(null);
  };

  // Keyboard Navigation & Shortcuts
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (isLocked || totalStudents === 0) return;

    // Don't intercept typing in inputs or textareas (e.g. edit reason)
    const target = e.target as HTMLElement;
    if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') {
      return;
    }

    const currentStudent = roster[focusedIndex];
    if (!currentStudent) return;

    const key = e.key.toUpperCase();

    if (key === '1' || key === 'P') {
      e.preventDefault();
      setStudentStatus(currentStudent.id, AttendanceRecordStatus.PRESENT);
      if (focusedIndex < totalStudents - 1) setFocusedIndex((i) => i + 1);
    } else if (key === '0' || key === 'A') {
      e.preventDefault();
      setStudentStatus(currentStudent.id, AttendanceRecordStatus.ABSENT);
      if (focusedIndex < totalStudents - 1) setFocusedIndex((i) => i + 1);
    } else if (key === 'L') {
      e.preventDefault();
      setStudentStatus(currentStudent.id, AttendanceRecordStatus.LEAVE);
      if (focusedIndex < totalStudents - 1) setFocusedIndex((i) => i + 1);
    } else if (key === 'E') {
      e.preventDefault();
      setStudentStatus(currentStudent.id, AttendanceRecordStatus.EXEMPT);
      if (focusedIndex < totalStudents - 1) setFocusedIndex((i) => i + 1);
    } else if (e.key === 'ArrowDown' || e.key === 'Enter') {
      e.preventDefault();
      if (focusedIndex < totalStudents - 1) setFocusedIndex((i) => i + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (focusedIndex > 0) setFocusedIndex((i) => i - 1);
    }
  };

  // Bulk Actions
  const handleMarkAllPresent = () => {
    if (isLocked) return;
    const newMap: Record<string, AttendanceRecordStatus> = {};
    for (const student of roster) {
      newMap[student.id] = AttendanceRecordStatus.PRESENT;
    }
    setStatusMap(newMap);
    setHasUnsavedChanges(true);
  };

  const handleMarkAllAbsent = () => {
    if (isLocked) return;
    const newMap: Record<string, AttendanceRecordStatus> = {};
    for (const student of roster) {
      newMap[student.id] = AttendanceRecordStatus.ABSENT;
    }
    setStatusMap(newMap);
    setHasUnsavedChanges(true);
  };

  const handleFillRemainingPresent = () => {
    if (isLocked) return;
    setStatusMap((prev) => {
      const updated = { ...prev };
      for (const student of roster) {
        if (!updated[student.id]) {
          updated[student.id] = AttendanceRecordStatus.PRESENT;
        }
      }
      return updated;
    });
    setHasUnsavedChanges(true);
  };

  const handleResetToSaved = () => {
    if (!rosterData?.roster) return;
    const initialMap: Record<string, AttendanceRecordStatus> = {};
    for (const student of rosterData.roster) {
      if (student.status) {
        initialMap[student.id] = student.status;
      }
    }
    setStatusMap(initialMap);
    setHasUnsavedChanges(false);
  };

  // Find earlier lecture today for this same teacher in this same batch
  const earlierLectureToday = React.useMemo(() => {
    if (!lecture || !Array.isArray(todayLectures)) return null;

    const candidates = todayLectures
      .filter(
        (l) =>
          l.id !== lecture.id &&
          l.batchId === lecture.batchId &&
          (l.periodNumber < lecture.periodNumber ||
            new Date(l.startsAt).getTime() <
              new Date(lecture.startsAt).getTime()) &&
          l.attendanceState !== AttendanceState.UNMARKED,
      )
      .sort((a, b) => b.periodNumber - a.periodNumber);

    return candidates[0] || null;
  }, [lecture, todayLectures]);

  const handleCopyFromEarlierLecture = async () => {
    if (!earlierLectureToday || isLocked) return;
    try {
      const res = await fetchRoster(earlierLectureToday.id).unwrap();
      if (res?.roster) {
        const copiedMap: Record<string, AttendanceRecordStatus> = {};
        for (const student of res.roster) {
          if (student.status) {
            copiedMap[student.id] = student.status;
          }
        }
        setStatusMap((prev) => ({
          ...prev,
          ...copiedMap,
        }));
        setHasUnsavedChanges(true);
        setSaveSuccessMessage(
          `Attendance successfully copied from Period ${earlierLectureToday.periodNumber} (${earlierLectureToday.subjectCode}). Review and save changes.`,
        );
      }
    } catch (err: any) {
      setSaveErrorMessage('Failed to load previous lecture attendance.');
    }
  };

  // Save Submission
  const handleSaveAttendance = async () => {
    if (!lectureId || unmarkedCount > 0 || isLocked) return;
    setSaveErrorMessage(null);
    setSaveSuccessMessage(null);

    try {
      if (session) {
        // Edit flow
        const changes = roster
          .filter((s) => statusMap[s.id] !== s.status)
          .map((s) => ({
            studentId: s.id,
            status: statusMap[s.id],
            reason: editReason.trim() || undefined,
          }));

        if (changes.length === 0) {
          setHasUnsavedChanges(false);
          setShowConfirmModal(false);
          setSaveSuccessMessage('No attendance status changes to save.');
          return;
        }

        await editAttendance({
          lectureId,
          expectedVersion: session.version,
          changes,
          reason: editReason.trim() || undefined,
        }).unwrap();

        setSaveSuccessMessage('Attendance records updated successfully.');
      } else {
        // First mark flow
        const records = roster.map((s) => ({
          studentId: s.id,
          status: statusMap[s.id],
        }));

        await markAttendance({
          lectureId,
          records,
        }).unwrap();

        setSaveSuccessMessage('Attendance marked and recorded successfully.');
      }

      setHasUnsavedChanges(false);
      setShowConfirmModal(false);
      refetch();
    } catch (err: any) {
      setShowConfirmModal(false);
      if (err?.status === 409 || err?.data?.code === 'VERSION_MISMATCH') {
        setVersionMismatchError(true);
      } else {
        setSaveErrorMessage(
          err?.data?.message || err?.message || 'Failed to save attendance records. Please check the network and try again.',
        );
      }
    }
  };

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3 text-muted-foreground p-6">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
        <span className="text-sm font-medium">Loading lecture roster and session state...</span>
      </div>
    );
  }

  if (isError || !rosterData || !lecture) {
    return (
      <div className="max-w-3xl mx-auto p-6 space-y-4">
        <Alert variant="destructive">
          <AlertCircle className="w-4 h-4" />
          <AlertDescription>
            {(error as any)?.data?.message || 'Unable to load attendance roster for this lecture.'}
          </AlertDescription>
        </Alert>
        <Button variant="outline" onClick={() => navigate('/teacher')} className="gap-2">
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Dashboard</span>
        </Button>
      </div>
    );
  }

  const blockSize = (lecture as any).blockSize || 1;
  const blockIndex = (lecture as any).blockIndex || 0;
  const startPeriod = blockIndex > 0 ? lecture.periodNumber - (blockIndex - 1) : lecture.periodNumber;
  const endPeriod = startPeriod + blockSize - 1;
  const blockPeriodLabel =
    blockSize > 1
      ? `Periods ${startPeriod} to ${endPeriod} (${blockSize} periods)`
      : `Period ${lecture.periodNumber}`;
  const rawSection = (lecture as any).sectionCode
    ? (lecture as any).sectionPartition
      ? `${(lecture as any).sectionPartition}:${(lecture as any).sectionCode}`
      : (lecture as any).sectionCode
    : lecture.subGroup;
  const sectionLabel = rawSection && rawSection !== 'ALL' ? rawSection.replace(/,/g, ' + ') : null;
  const room = (lecture as any).roomLabel || lecture.room;

  return (
    <div
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6 outline-none"
    >
      {/* Top Breadcrumb & Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              if (hasUnsavedChanges) {
                if (window.confirm('You have unsaved attendance marks. Are you sure you want to leave?')) {
                  navigate('/teacher');
                }
              } else {
                navigate('/teacher');
              }
            }}
            className="gap-2 text-xs"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Dashboard</span>
          </Button>
          <span className="text-muted-foreground">/</span>
          <span className="text-xs font-semibold text-foreground">Attendance Session</span>
        </div>

        {/* Lock / Editable Status Badge */}
        <div className="flex items-center gap-2">
          {isLocked ? (
            <Badge variant="destructive" className="gap-1.5 py-1 px-3">
              <Lock className="w-3.5 h-3.5" />
              <span>Attendance Locked (Read Only)</span>
            </Badge>
          ) : session?.editableUntil ? (
            <Badge variant="outline" className="gap-1.5 py-1 px-3 border-amber-500/40 text-amber-600 dark:text-amber-400 bg-amber-500/10">
              <Clock className="w-3.5 h-3.5" />
              <span>Editable until {new Date(session.editableUntil).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} IST</span>
            </Badge>
          ) : (
            <Badge variant="outline" className="gap-1.5 py-1 px-3 border-emerald-500/40 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Ready to Mark</span>
            </Badge>
          )}
        </div>
      </div>

      {/* Version Mismatch Prompt Banner */}
      {versionMismatchError && (
        <Alert variant="destructive" className="border-rose-500/40 bg-rose-500/10">
          <AlertTriangle className="w-4 h-4" />
          <AlertDescription className="flex items-center justify-between gap-4">
            <span>
              <strong>Version Conflict:</strong> Attendance records were modified by another session or an administrator. Reload the latest records to avoid overwriting changes.
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setVersionMismatchError(false);
                refetch();
              }}
              className="gap-1.5 bg-background text-xs shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reload Latest</span>
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Error or Success alerts */}
      {saveErrorMessage && (
        <Alert variant="destructive">
          <AlertCircle className="w-4 h-4" />
          <AlertDescription>{saveErrorMessage}</AlertDescription>
        </Alert>
      )}
      {saveSuccessMessage && (
        <Alert className="border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4" />
          <AlertDescription>{saveSuccessMessage}</AlertDescription>
        </Alert>
      )}

      {/* Lecture Context Header Card */}
      <div className="bg-card border-2 border-border rounded-2xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              <Badge className="font-mono bg-primary/20 text-primary border-primary/30 text-xs font-bold">
                {lecture.subjectCode}
              </Badge>
              {sectionLabel && (
                <Badge variant="outline" className="border-cyan-500/40 text-cyan-600 dark:text-cyan-400 bg-cyan-500/10 text-xs font-semibold font-mono">
                  Section: {sectionLabel}
                </Badge>
              )}
              <Badge variant="secondary" className="text-xs font-mono font-semibold">
                {blockPeriodLabel}
              </Badge>
            </div>
                <h1 className="text-xl font-bold tracking-tight text-foreground">
                  {lecture.subjectName}
                </h1>
                <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground mt-2">
                  <span className="flex items-center gap-1.5">
                    <GraduationCap className="w-4 h-4" />
                    <span>Batch: <strong className="text-foreground">{lecture.batchCode}</strong></span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Calendar className="w-4 h-4" />
                    <span>Date: <strong className="text-foreground">{lecture.lectureDate}</strong></span>
                  </span>
                  {room && (
                    <span className="flex items-center gap-1.5">
                      <MapPin className="w-4 h-4" />
                      <span>Room: <strong className="text-foreground">{room}</strong></span>
                    </span>
                  )}
                </div>
              </div>

              {/* Save & Reset Actions Bar */}
              <div className="flex flex-wrap items-center gap-2 self-start md:self-center">
                {hasUnsavedChanges && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleResetToSaved}
                    className="gap-1.5 text-xs text-muted-foreground"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </Button>
                )}
                <Button
                  size="sm"
                  disabled={isLocked || unmarkedCount > 0 || isSaving || !hasUnsavedChanges}
                  onClick={() => setShowConfirmModal(true)}
                  className="gap-2 text-xs font-semibold border-2 border-primary"
                >
                  {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  <span>{isAlreadyMarked ? 'Update Attendance' : 'Save Attendance'}</span>
                </Button>
              </div>
            </div>

            {/* Block Attendance Notice */}
            {blockSize > 1 && (
              <div className="p-3 bg-indigo-500/10 border border-indigo-500/20 rounded-xl text-indigo-700 dark:text-indigo-300 text-xs flex items-center gap-2">
                <Sparkles className="w-4 h-4 shrink-0 text-indigo-500" />
                <span>
                  This session is for a <strong>{blockSize}-period block</strong> ({blockPeriodLabel}) and counts for <strong>{blockSize} periods</strong> of attendance. Marking attendance here applies to the entire block.
                </span>
              </div>
            )}

        {/* Warning if unassigned students detected for lab roster */}
        {rosterData.unassignedStudentsWarningCount && rosterData.unassignedStudentsWarningCount > 0 ? (
          <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-amber-700 dark:text-amber-300 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              <strong>Note:</strong> {rosterData.unassignedStudentsWarningCount} students in batch {lecture.batchCode} have no sub-group assigned and are excluded from this lab roster.
            </span>
          </div>
        ) : null}

        {/* Live Counters Banner */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5 pt-2 border-t text-center">
          <div className="p-2.5 rounded-xl bg-muted/40 border">
            <div className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Total</div>
            <div className="text-lg font-bold text-foreground mt-0.5">{totalStudents}</div>
          </div>
          <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300">
            <div className="text-[11px] font-semibold uppercase tracking-wider">Present</div>
            <div className="text-lg font-bold mt-0.5">{presentCount} <span className="text-xs font-medium">({attendancePercentage}%)</span></div>
          </div>
          <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-300">
            <div className="text-[11px] font-semibold uppercase tracking-wider">Absent</div>
            <div className="text-lg font-bold mt-0.5">{absentCount}</div>
          </div>
          <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-300">
            <div className="text-[11px] font-semibold uppercase tracking-wider">Leave</div>
            <div className="text-lg font-bold mt-0.5">{leaveCount}</div>
          </div>
          <div className="p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-700 dark:text-cyan-300">
            <div className="text-[11px] font-semibold uppercase tracking-wider">Exempt</div>
            <div className="text-lg font-bold mt-0.5">{exemptCount}</div>
          </div>
          <div className={`p-2.5 rounded-xl border ${unmarkedCount > 0 ? 'bg-amber-500/10 border-amber-500/40 text-amber-700 dark:text-amber-300' : 'bg-muted/40 text-muted-foreground'}`}>
            <div className="text-[11px] font-semibold uppercase tracking-wider">Unmarked</div>
            <div className="text-lg font-bold mt-0.5">{unmarkedCount}</div>
          </div>
        </div>

        {/* Quick Bulk Actions & Keyboard Hint Toolbar */}
        {!isLocked && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-muted-foreground mr-1">Bulk:</span>
              <Button
                variant="outline"
                size="sm"
                onClick={handleMarkAllPresent}
                className="h-7 text-xs border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10"
              >
                Mark All Present
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleMarkAllAbsent}
                className="h-7 text-xs border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
              >
                Mark All Absent
              </Button>
              {unmarkedCount > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleFillRemainingPresent}
                  className="h-7 text-xs text-muted-foreground hover:text-foreground"
                >
                  Fill Remaining Present ({unmarkedCount})
                </Button>
              )}
              {earlierLectureToday && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isCopyingLecture}
                  onClick={handleCopyFromEarlierLecture}
                  className="h-7 text-xs border-indigo-500/40 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10 gap-1.5 font-medium shadow-2xs"
                  title={`Copy attendance from Period ${earlierLectureToday.periodNumber} (${earlierLectureToday.subjectCode}) marked earlier today`}
                >
                  {isCopyingLecture ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>
                    Copy from Period {earlierLectureToday.periodNumber} (earlier today)
                  </span>
                </Button>
              )}
            </div>

            {/* Keyboard shortcut legend */}
            <div className="hidden lg:flex items-center gap-2 text-[11px] text-muted-foreground font-mono bg-muted/30 px-3 py-1.5 rounded-xl border">
              <span>Keys:</span>
              <kbd className="px-1.5 py-0.5 rounded bg-muted border font-bold">1</kbd>/<kbd className="px-1.5 py-0.5 rounded bg-muted border font-bold">P</kbd> Present
              <span className="text-muted-foreground/60">•</span>
              <kbd className="px-1.5 py-0.5 rounded bg-muted border font-bold">0</kbd>/<kbd className="px-1.5 py-0.5 rounded bg-muted border font-bold">A</kbd> Absent
              <span className="text-muted-foreground/60">•</span>
              <kbd className="px-1.5 py-0.5 rounded bg-muted border font-bold">L</kbd> Leave
              <span className="text-muted-foreground/60">•</span>
              <kbd className="px-1.5 py-0.5 rounded bg-muted border font-bold">E</kbd> Exempt
              <span className="text-muted-foreground/60">•</span>
              <kbd className="px-1.5 py-0.5 rounded bg-muted border font-bold">↓</kbd>/<kbd className="px-1.5 py-0.5 rounded bg-muted border font-bold">Enter</kbd> Next
            </div>
          </div>
        )}
      </div>

      {/* Roster Table / Interactive Student List */}
      <div
        ref={rosterTableRef}
        className="bg-card border-2 border-border rounded-2xl overflow-hidden"
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b bg-muted/40 text-muted-foreground font-semibold">
                <th className="py-3.5 px-4 w-12 text-center">#</th>
                <th className="py-3.5 px-4">Student</th>
                <th className="py-3.5 px-4 font-mono">Admission No</th>
                {lecture.subGroup && <th className="py-3.5 px-4 text-center">Subgroup</th>}
                <th className="py-3.5 px-4 text-center w-80">Attendance Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {roster.map((student, idx) => {
                const currentStatus = statusMap[student.id];
                const isFocused = focusedIndex === idx;

                return (
                  <tr
                    key={student.id}
                    onClick={() => setFocusedIndex(idx)}
                    className={`transition-colors cursor-pointer ${
                      isFocused ? 'bg-primary/10' : 'hover:bg-muted/10'
                    } ${!currentStatus && !isLocked ? 'bg-amber-500/5' : ''}`}
                  >
                    <td className="py-3 px-4 text-center font-mono text-muted-foreground text-[11px]">
                      {idx + 1}
                    </td>

                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-full bg-primary/20 text-primary font-bold text-xs flex items-center justify-center shrink-0">
                          {(student.name || (student as any).studentName || 'Student')
                            .split(' ')
                            .map((p: string) => p[0])
                            .slice(0, 2)
                            .join('')
                            .toUpperCase()}
                        </div>
                        <span className="font-semibold text-foreground text-xs">
                          {student.name || (student as any).studentName}
                        </span>
                      </div>
                    </td>

                    <td className="py-3 px-4 font-mono text-muted-foreground">
                      {student.admissionNumber}
                    </td>

                    {lecture.subGroup && (
                      <td className="py-3 px-4 text-center">
                        <Badge variant="outline" className="text-[10px]">
                          {student.subGroup || 'All'}
                        </Badge>
                      </td>
                    )}

                    <td className="py-3 px-4">
                      <div className="flex items-center justify-center gap-1.5">
                        {/* Segmented 4-color buttons */}
                        <button
                          type="button"
                          disabled={isLocked}
                          onClick={(e) => {
                            e.stopPropagation();
                            setStudentStatus(student.id, AttendanceRecordStatus.PRESENT);
                            setFocusedIndex(idx);
                          }}
                          className={`px-3 py-1.5 rounded-lg font-bold text-xs transition border cursor-pointer disabled:cursor-not-allowed ${
                            currentStatus === AttendanceRecordStatus.PRESENT
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-muted/40 text-muted-foreground border-transparent hover:border-emerald-500/40 hover:text-emerald-600 dark:hover:text-emerald-400'
                          }`}
                          title="Present (Key: 1 or P)"
                        >
                          P
                        </button>

                        <button
                          type="button"
                          disabled={isLocked}
                          onClick={(e) => {
                            e.stopPropagation();
                            setStudentStatus(student.id, AttendanceRecordStatus.ABSENT);
                            setFocusedIndex(idx);
                          }}
                          className={`px-3 py-1.5 rounded-lg font-bold text-xs transition border cursor-pointer disabled:cursor-not-allowed ${
                            currentStatus === AttendanceRecordStatus.ABSENT
                              ? 'bg-rose-600 text-white border-rose-600'
                              : 'bg-muted/40 text-muted-foreground border-transparent hover:border-rose-500/40 hover:text-rose-600 dark:hover:text-rose-400'
                          }`}
                          title="Absent (Key: 0 or A)"
                        >
                          A
                        </button>

                        <button
                          type="button"
                          disabled={isLocked}
                          onClick={(e) => {
                            e.stopPropagation();
                            setStudentStatus(student.id, AttendanceRecordStatus.LEAVE);
                            setFocusedIndex(idx);
                          }}
                          className={`px-3 py-1.5 rounded-lg font-bold text-xs transition border cursor-pointer disabled:cursor-not-allowed ${
                            currentStatus === AttendanceRecordStatus.LEAVE
                              ? 'bg-amber-600 text-white border-amber-600'
                              : 'bg-muted/40 text-muted-foreground border-transparent hover:border-amber-500/40 hover:text-amber-600 dark:hover:text-amber-400'
                          }`}
                          title="Approved Leave (Key: L)"
                        >
                          L
                        </button>

                        <button
                          type="button"
                          disabled={isLocked}
                          onClick={(e) => {
                            e.stopPropagation();
                            setStudentStatus(student.id, AttendanceRecordStatus.EXEMPT);
                            setFocusedIndex(idx);
                          }}
                          className={`px-3 py-1.5 rounded-lg font-bold text-xs transition border cursor-pointer disabled:cursor-not-allowed ${
                            currentStatus === AttendanceRecordStatus.EXEMPT
                              ? 'bg-cyan-600 text-white border-cyan-600'
                              : 'bg-muted/40 text-muted-foreground border-transparent hover:border-cyan-500/40 hover:text-cyan-600 dark:hover:text-cyan-400'
                          }`}
                          title="Exempt (Key: E)"
                        >
                          E
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confirmation Save Dialog Modal */}
      {showConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm">
          <div className="bg-card border-2 border-border rounded-2xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-primary" />
              <span>Confirm Attendance Submission</span>
            </h3>

            <p className="text-xs text-muted-foreground">
              Please verify the attendance summary for <strong>{lecture.subjectCode}</strong> ({lecture.batchCode}):
            </p>

            <div className="grid grid-cols-2 gap-2 p-3 bg-muted/40 rounded-xl border text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Present:</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">{presentCount}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Absent:</span>
                <span className="font-bold text-rose-600 dark:text-rose-400">{absentCount}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Leave:</span>
                <span className="font-bold text-amber-600 dark:text-amber-400">{leaveCount}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Exempt:</span>
                <span className="font-bold text-cyan-600 dark:text-cyan-400">{exemptCount}</span>
              </div>
              <div className="col-span-2 pt-2 border-t flex justify-between font-bold text-foreground">
                <span>Total Enrolled:</span>
                <span>{totalStudents} ({attendancePercentage}% attendance)</span>
              </div>
            </div>

            {/* Optional Reason field when editing past session */}
            {isAlreadyMarked && (
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">
                  Reason for update (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Corrected marked student arrival"
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-background border rounded-xl focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowConfirmModal(false)}
                className="text-xs"
              >
                Cancel
              </Button>
              <Button
                size="sm"
                disabled={isSaving}
                onClick={handleSaveAttendance}
                className="gap-1.5 text-xs font-semibold"
              >
                {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Confirm & Submit</span>
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
