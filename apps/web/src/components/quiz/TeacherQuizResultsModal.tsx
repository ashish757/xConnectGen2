import * as React from 'react';
import {
  useGetTeacherQuizResultsQuery,
  useCorrectKeyMutation,
  useUpdateQuizNormalizationMutation,
} from '../../api/apiSlice';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Alert, AlertDescription } from '../ui/alert';
import { MathText } from '@xconnect/ui';
import {
  X,
  Download,
  Users,
  CheckCircle2,
  Award,
  TrendingUp,
  AlertTriangle,
  AlertCircle,
  Loader2,
  Edit3,
  Search,
  BookOpen,
} from 'lucide-react';
import type { TeacherQuestionAnalysis } from '@xconnect/contracts';

interface TeacherQuizResultsModalProps {
  isOpen: boolean;
  onClose: () => void;
  quizId: string;
}

export function TeacherQuizResultsModal({
  isOpen,
  onClose,
  quizId,
}: TeacherQuizResultsModalProps) {
  const { data: results, isLoading, error } = useGetTeacherQuizResultsQuery(quizId, {
    skip: !isOpen || !quizId,
  });

  const [correctKey, { isLoading: isCorrectingKey }] = useCorrectKeyMutation();
  const [updateNormalization, { isLoading: isSavingNormalization }] =
    useUpdateQuizNormalizationMutation();

  const [activeTab, setActiveTab] = React.useState<'questions' | 'students'>('questions');
  const [searchStudent, setSearchStudent] = React.useState('');
  const [customMaxInput, setCustomMaxInput] = React.useState<string>('');
  const [normalizationError, setNormalizationError] = React.useState<string | null>(null);
  const [selectedQuestionForCorrection, setSelectedQuestionForCorrection] = React.useState<{
    questionId: string;
    questionText: string;
    options: Array<{ id: string; text: string; isCorrect: boolean }>;
    currentCorrectId: string;
  } | null>(null);
  const [newCorrectOptionId, setNewCorrectOptionId] = React.useState<string>('');
  const [keyCorrectionError, setKeyCorrectionError] = React.useState<string | null>(null);
  const [keyCorrectionSuccess, setKeyCorrectionSuccess] = React.useState<string | null>(null);

  if (!isOpen) return null;

  const originalMaxMarks = results?.quiz.questionCount || results?.questions.length || 0;
  const activeTargetMaxMarks = results?.quiz.normalizedMaxMarks ?? null;
  const displayMaxMarks = activeTargetMaxMarks ?? originalMaxMarks;

  const scaleScore = (raw: number | null | undefined): number | null => {
    if (raw == null) return null;
    if (!activeTargetMaxMarks || originalMaxMarks <= 0) return raw;
    return Math.round((raw / originalMaxMarks) * activeTargetMaxMarks * 100) / 100;
  };

  const handleApplyNormalization = async (target: number | null) => {
    setNormalizationError(null);
    if (target !== null && (isNaN(target) || target < 0.5)) {
      setNormalizationError('Target max marks must be at least 0.5.');
      return;
    }
    try {
      await updateNormalization({ quizId, normalizedMaxMarks: target }).unwrap();
      if (target === null) setCustomMaxInput('');
    } catch (err: any) {
      setNormalizationError(
        err?.data?.message || err?.message || 'Failed to update marks normalization.',
      );
    }
  };

  const handleExportCsv = () => {
    if (!results) return;
    const headers = [
      'Admission Number',
      'Student Name',
      'College Email',
      'Sub Group',
      'Status',
      'Attendance',
      'Raw Score',
      'Original Total Marks',
      activeTargetMaxMarks ? 'Normalized Score' : 'Counted Score',
      'Target Max Marks',
      'Percentage (%)',
      'Void Reason',
      'Submitted At',
    ];

    const rows = results.attempts.map((att) => {
      const baseScore =
        att.countedScore != null ? att.countedScore : att.score != null ? att.score : null;
      const scaled = scaleScore(baseScore);
      return [
        `"${att.admissionNumber || ''}"`,
        `"${att.studentName || ''}"`,
        `"${att.collegeEmail || ''}"`,
        `"${att.subGroup || 'All'}"`,
        `"${att.status}"`,
        `"${att.attendanceStatus || 'N/A'}"`,
        att.rawScore != null ? att.rawScore : att.score != null ? att.score : '',
        att.totalQuestions != null ? att.totalQuestions : originalMaxMarks,
        scaled != null ? scaled : '',
        displayMaxMarks,
        att.percentage != null ? `${att.percentage}%` : '',
        `"${att.voidReason || ''}"`,
        att.submittedAt ? `"${new Date(att.submittedAt).toLocaleString()}"` : 'N/A',
      ];
    });

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute(
      'download',
      `${results.quiz.title.replace(/\s+/g, '_')}_results.csv`,
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleExportPdf = () => {
    if (!results) return;
    const win = window.open('', '_blank', 'width=960,height=720');
    if (!win) return;
    const rowsHtml = results.attempts
      .map((att) => {
        const baseScore =
          att.countedScore != null ? att.countedScore : att.score != null ? att.score : null;
        const scaled = scaleScore(baseScore);
        const scoreCell =
          scaled != null ? `${scaled} / ${displayMaxMarks}` : '—';
        return `<tr>
          <td>${att.admissionNumber || ''}</td>
          <td>${att.studentName || ''}</td>
          <td>${att.subGroup || 'All'}</td>
          <td>${att.status}</td>
          <td>${scoreCell}</td>
          <td>${att.percentage != null ? `${att.percentage}%` : '—'}</td>
        </tr>`;
      })
      .join('');
    win.document.write(`<!doctype html><html><head><title>${results.quiz.title} - Report</title>
      <style>
        body { font-family: system-ui, sans-serif; padding: 24px; color: #111; }
        h1 { font-size: 18px; margin: 0 0 4px; }
        p { font-size: 12px; color: #555; margin: 0 0 16px; }
        table { width: 100%; border-collapse: collapse; font-size: 12px; }
        th, td { border: 1px solid #ddd; padding: 6px 8px; text-align: left; }
        th { background: #f4f4f5; }
      </style></head><body>
      <h1>${results.quiz.title} (${results.quiz.batchCode})</h1>
      <p>Max Marks: ${displayMaxMarks}${activeTargetMaxMarks ? ` (Normalized from ${originalMaxMarks})` : ''} • Average: ${scaleScore(results.summary.averageScore) ?? 0} / ${displayMaxMarks}</p>
      <table><thead><tr>
        <th>Admission No</th><th>Student Name</th><th>Sub Group</th><th>Status</th><th>Score</th><th>%</th>
      </tr></thead><tbody>${rowsHtml}</tbody></table>
      </body></html>`);
    win.document.close();
    win.focus();
    win.print();
  };

  const handleOpenKeyCorrection = (q: TeacherQuestionAnalysis) => {
    setSelectedQuestionForCorrection({
      questionId: q.questionId,
      questionText: q.text,
      options: q.options,
      currentCorrectId: q.correctOptionId,
    });
    setNewCorrectOptionId(q.correctOptionId);
    setKeyCorrectionError(null);
    setKeyCorrectionSuccess(null);
  };

  const handleApplyKeyCorrection = async () => {
    if (!selectedQuestionForCorrection || !newCorrectOptionId) return;
    setKeyCorrectionError(null);
    setKeyCorrectionSuccess(null);

    try {
      const res = await correctKey({
        quizId,
        questionId: selectedQuestionForCorrection.questionId,
        newOptionId: newCorrectOptionId,
      }).unwrap();

      setKeyCorrectionSuccess(
        `Answer key successfully updated! Recalculated ${res.attemptsUpdated} student submission(s).`,
      );
      setTimeout(() => {
        setSelectedQuestionForCorrection(null);
      }, 1500);
    } catch (err: any) {
      setKeyCorrectionError(
        err?.data?.message || err?.message || 'Failed to update answer key.',
      );
    }
  };

  const filteredAttempts = results?.attempts.filter((att) => {
    if (!searchStudent) return true;
    const query = searchStudent.toLowerCase();
    return (
      att.studentName.toLowerCase().includes(query) ||
      att.admissionNumber.toLowerCase().includes(query)
    );
  }) || [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-background/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-5xl bg-card border-2 border-border rounded-3xl flex flex-col h-[94vh] overflow-hidden">
        {/* Header */}
        <header className="px-6 py-4 border-b shrink-0 bg-muted/20 flex items-center justify-between">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold tracking-tight text-foreground line-clamp-1">
                {results?.quiz.title || 'Loading Quiz Results...'}
              </h2>
              {results?.quiz.batchCode && (
                <Badge variant="outline" className="font-mono text-xs">
                  {results.quiz.batchCode}
                </Badge>
              )}
              {results?.quiz.subGroup && (
                <Badge variant="secondary" className="text-xs">
                  {results.quiz.subGroup}
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Assessment Analytics & Continuous Evaluation
            </p>
            {results?.quiz.lectureId && (
              <div className="flex flex-wrap items-center gap-2 mt-2 pt-2 border-t text-xs">
                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <BookOpen className="w-3.5 h-3.5 text-primary" />
                  <span>Linked Lecture:</span>
                  <span className="font-semibold text-foreground">
                    {results.quiz.subjectCode || 'Lecture'} • Period {results.quiz.periodNumber || 1} • {results.quiz.lectureDate || ''}
                  </span>
                </div>
                {results.isProvisional ? (
                  <Badge variant="outline" className="text-[10px] bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-300">
                    Provisional (Attendance Not Locked)
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-[10px] bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-300">
                    Finalized
                  </Badge>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            {results && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleExportCsv}
                  className="gap-1.5 text-xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleExportPdf}
                  className="gap-1.5 text-xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export PDF</span>
                </Button>
              </>
            )}
            <button
              onClick={onClose}
              className="p-2 rounded-full hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </header>

        {isLoading ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 text-muted-foreground">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
            <p className="text-sm">Calculating quiz results and student analytics...</p>
          </div>
        ) : error || !results ? (
          <div className="flex-1 p-6 flex flex-col items-center justify-center text-center">
            <AlertTriangle className="w-10 h-10 text-destructive mb-2" />
            <h3 className="text-base font-semibold text-foreground">Could not load results</h3>
            <p className="text-xs text-muted-foreground mt-1 max-w-sm">
              Please ensure you own this quiz and that user-service is reachable.
            </p>
          </div>
        ) : (
          <div className="flex-1 flex flex-col overflow-hidden">
            {/* Top Metrics Cards */}
            <div className="px-6 py-4 bg-muted/10 border-b grid grid-cols-2 sm:grid-cols-4 gap-4 shrink-0">
              <div className="p-3 bg-card border rounded-2xl space-y-1">
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Users className="w-3.5 h-3.5 text-primary" />
                  <span>Enrolled / Attempts</span>
                </div>
                <div className="text-xl font-bold text-foreground">
                  {results.summary.totalSubmitted} / {results.summary.totalEnrolled}
                </div>
                <div className="text-[10px] text-muted-foreground">
                  {results.summary.totalEnrolled > 0
                    ? `${Math.round((results.summary.totalSubmitted / results.summary.totalEnrolled) * 100)}% turnout`
                    : 'No students enrolled'}
                </div>
              </div>

              <div className="p-3 bg-card border rounded-2xl space-y-1">
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Average Score</span>
                </div>
                <div className="text-xl font-bold text-foreground">
                  {scaleScore(results.summary.averageScore) ?? 0}
                  <span className="text-xs text-muted-foreground font-normal ml-1">
                    / {displayMaxMarks}
                  </span>
                </div>
                <div className="text-[10px] text-emerald-600 dark:text-emerald-400">
                  {originalMaxMarks > 0
                    ? `${Math.round((results.summary.averageScore / originalMaxMarks) * 100)}% average`
                    : ''}
                </div>
              </div>

              <div className="p-3 bg-card border rounded-2xl space-y-1">
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Award className="w-3.5 h-3.5 text-amber-500" />
                  <span>Highest Score</span>
                </div>
                <div className="text-xl font-bold text-foreground">
                  {scaleScore(results.summary.highestScore) ?? 0}
                  <span className="text-xs text-muted-foreground font-normal ml-1">
                    / {displayMaxMarks}
                  </span>
                </div>
                <div className="text-[10px] text-muted-foreground">Top batch mark</div>
              </div>

              <div className="p-3 bg-card border rounded-2xl space-y-1">
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <CheckCircle2 className="w-3.5 h-3.5 text-sky-500" />
                  <span>Lowest Score</span>
                </div>
                <div className="text-xl font-bold text-foreground">
                  {scaleScore(results.summary.lowestScore) ?? 0}
                  <span className="text-xs text-muted-foreground font-normal ml-1">
                    / {displayMaxMarks}
                  </span>
                </div>
                <div className="text-[10px] text-muted-foreground">Minimum batch mark</div>
              </div>
            </div>

            {/* Marks Normalization Bar (only for completed quizzes) */}
            {results.quiz.derivedState === 'CLOSED' && originalMaxMarks > 0 && (
              <div className="px-6 py-2.5 border-b bg-muted/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold text-foreground">Normalize Marks:</span>
                  <span className="text-muted-foreground">
                    Original {originalMaxMarks} marks
                  </span>
                  {activeTargetMaxMarks && (
                    <Badge variant="secondary" className="text-[10px]">
                      Scaled to {activeTargetMaxMarks}
                    </Badge>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant={activeTargetMaxMarks === null ? 'default' : 'outline'}
                    className="h-7 px-2.5 text-xs"
                    disabled={isSavingNormalization}
                    onClick={() => handleApplyNormalization(null)}
                  >
                    Original ({originalMaxMarks})
                  </Button>
                  {[5, 10, 20].map((preset) => (
                    <Button
                      key={preset}
                      type="button"
                      size="sm"
                      variant={activeTargetMaxMarks === preset ? 'default' : 'outline'}
                      className="h-7 px-2.5 text-xs"
                      disabled={isSavingNormalization}
                      onClick={() => handleApplyNormalization(preset)}
                    >
                      {preset}
                    </Button>
                  ))}
                  <div className="flex items-center gap-1 ml-1">
                    <input
                      type="number"
                      min={0.5}
                      step="0.5"
                      placeholder="Custom"
                      value={customMaxInput}
                      onChange={(e) => setCustomMaxInput(e.target.value)}
                      className="w-20 h-7 px-2 text-xs rounded-lg border bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="h-7 px-2.5 text-xs"
                      disabled={isSavingNormalization || !customMaxInput}
                      onClick={() => handleApplyNormalization(Number(customMaxInput))}
                    >
                      Apply
                    </Button>
                  </div>
                </div>
                {normalizationError && (
                  <p className="w-full text-[11px] text-destructive">{normalizationError}</p>
                )}
              </div>
            )}

            {/* Navigation Tabs */}
            <div className="px-6 py-2.5 border-b bg-muted/20 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setActiveTab('questions')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                    activeTab === 'questions'
                      ? 'bg-card text-foreground border-2 border-border'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Questions & Answer Key ({results.questions.length})
                </button>
                <button
                  onClick={() => setActiveTab('students')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                    activeTab === 'students'
                      ? 'bg-card text-foreground border-2 border-border'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Student Submissions ({results.attempts.length})
                </button>
              </div>

              {activeTab === 'students' && (
                <div className="relative w-64">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-muted-foreground" />
                  <input
                    type="text"
                    value={searchStudent}
                    onChange={(e) => setSearchStudent(e.target.value)}
                    placeholder="Search by student name or roll..."
                    className="w-full bg-background border rounded-lg pl-8 pr-3 py-1 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
              )}
            </div>

            {/* Main Content Area */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {activeTab === 'questions' ? (
                <div className="space-y-4">
                  <div className="p-3 bg-muted/30 border rounded-2xl flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      Review per-question correctness metrics. If a question was author-keyed incorrectly, use <strong>Change Key</strong> to recalculate scores for all submissions in real-time.
                    </span>
                  </div>

                  {results.questions.map((q, idx) => (
                    <div
                      key={q.questionId}
                      className="p-5 bg-card border-2 border-border hover:border-primary/50 transition-colors rounded-2xl space-y-3"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-primary px-2 py-0.5 rounded bg-primary/10">
                              Q{idx + 1}
                            </span>
                            <span className="text-xs font-semibold text-muted-foreground">
                              {q.correctCount} / {q.totalAnswered} correct ({q.accuracyPercentage}%)
                            </span>
                          </div>
                          <div className="text-sm font-medium text-foreground">
                            <MathText content={q.text} />
                          </div>
                        </div>

                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleOpenKeyCorrection(q)}
                          className="gap-1.5 text-xs text-muted-foreground hover:text-foreground shrink-0"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Change Key</span>
                        </Button>
                      </div>

                      {/* Options Grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
                        {q.options.map((opt) => (
                          <div
                            key={opt.id}
                            className={`p-3 rounded-xl border flex items-center justify-between gap-3 text-xs ${
                              opt.isCorrect
                                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 font-medium'
                                : 'border-border bg-muted/20 text-foreground'
                            }`}
                          >
                            <div className="flex items-center gap-2 flex-1 min-w-0">
                              {opt.isCorrect && (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              )}
                              <MathText content={opt.text} className="flex-1" />
                            </div>
                            <span className="text-[11px] text-muted-foreground font-mono shrink-0">
                              {opt.selectionCount} picks
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="border-2 border-border rounded-2xl overflow-hidden bg-card">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b bg-muted/40 text-muted-foreground">
                        <th className="py-3 px-4 font-semibold">Student</th>
                        <th className="py-3 px-4 font-semibold">Admission No</th>
                        <th className="py-3 px-4 font-semibold">SubGroup</th>
                        <th className="py-3 px-4 font-semibold">Status</th>
                        <th className="py-3 px-4 font-semibold text-center">Attendance</th>
                        <th className="py-3 px-4 font-semibold">Score</th>
                        <th className="py-3 px-4 font-semibold">Submitted At</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {filteredAttempts.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-muted-foreground">
                            No student submissions found matching the criteria.
                          </td>
                        </tr>
                      ) : (
                        filteredAttempts.map((att) => (
                          <tr key={att.studentId} className="hover:bg-muted/10 transition-colors">
                            <td className="py-3 px-4 font-medium text-foreground">
                              {att.studentName}
                            </td>
                            <td className="py-3 px-4 font-mono text-muted-foreground">
                              {att.admissionNumber}
                            </td>
                            <td className="py-3 px-4">
                              <Badge variant="outline" className="text-[10px]">
                                {att.subGroup || 'All'}
                              </Badge>
                            </td>
                            <td className="py-3 px-4">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                  att.status === 'SUBMITTED'
                                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                    : att.status === 'TIMED_OUT'
                                    ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                                    : 'bg-muted text-muted-foreground'
                                }`}
                              >
                                {att.status === 'SUBMITTED'
                                  ? 'Submitted'
                                  : att.status === 'TIMED_OUT'
                                  ? 'Timed Out'
                                  : 'Not Attempted'}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-center">
                              {att.attendanceStatus === 'PRESENT' ? (
                                <Badge variant="outline" className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-300 text-[10px]">
                                  Present
                                </Badge>
                              ) : att.attendanceStatus === 'ABSENT' ? (
                                <Badge variant="outline" className="bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-300 text-[10px]">
                                  Absent
                                </Badge>
                              ) : att.attendanceStatus === 'LEAVE' ? (
                                <Badge variant="outline" className="bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-300 text-[10px]">
                                  Leave
                                </Badge>
                              ) : att.attendanceStatus === 'EXEMPT' ? (
                                <Badge variant="outline" className="bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border-cyan-300 text-[10px]">
                                  Exempt
                                </Badge>
                              ) : (
                                <span className="text-muted-foreground text-[11px]">—</span>
                              )}
                            </td>
                            <td className="py-3 px-4 font-bold text-foreground">
                              {att.voidReason ? (
                                <div className="space-y-0.5">
                                  <div className="text-rose-600 dark:text-rose-400">
                                    0 / {displayMaxMarks}{' '}
                                    <span className="text-[10px] font-semibold uppercase px-1.5 py-0.2 rounded bg-rose-500/10">
                                      Voided
                                    </span>
                                  </div>
                                  <div className="text-[10px] text-rose-500 font-normal">
                                    {att.voidReason}
                                  </div>
                                  {att.rawScore != null && (
                                    <div className="text-[10px] text-muted-foreground font-normal">
                                      Raw: {att.rawScore} / {att.totalQuestions}
                                    </div>
                                  )}
                                </div>
                              ) : att.score != null ? (
                                <div>
                                  <span>
                                    {scaleScore(
                                      att.countedScore != null ? att.countedScore : att.score,
                                    )}{' '}
                                    / {displayMaxMarks}
                                    <span className="text-[11px] font-normal text-muted-foreground ml-1">
                                      ({att.percentage}%)
                                    </span>
                                  </span>
                                  {activeTargetMaxMarks != null && (
                                    <div className="text-[10px] text-muted-foreground font-normal">
                                      Raw: {att.countedScore != null ? att.countedScore : att.score} /{' '}
                                      {att.totalQuestions ?? originalMaxMarks}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span className="text-muted-foreground font-normal">—</span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-muted-foreground">
                              {att.submittedAt
                                ? new Date(att.submittedAt).toLocaleTimeString([], {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                    second: '2-digit',
                                  })
                                : '—'}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Key Correction Modal Overlay */}
        {selectedQuestionForCorrection && (
          <div className="absolute inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-lg bg-card border-2 border-border rounded-2xl p-6 space-y-4 animate-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
                    <Edit3 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-foreground">
                      Change Correct Answer Key
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Select the true correct option
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setSelectedQuestionForCorrection(null)}
                  className="p-1 rounded-full hover:bg-muted text-muted-foreground"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3 bg-muted/30 border rounded-xl space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Question
                </span>
                <p className="text-xs text-foreground font-medium">
                  {selectedQuestionForCorrection.questionText}
                </p>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-semibold text-foreground">Select New Correct Option:</span>
                <div className="space-y-2">
                  {selectedQuestionForCorrection.options.map((opt) => (
                    <label
                      key={opt.id}
                      onClick={() => setNewCorrectOptionId(opt.id)}
                      className={`flex items-center gap-3 p-3 rounded-xl border text-xs cursor-pointer transition-colors ${
                        newCorrectOptionId === opt.id
                          ? 'border-primary bg-primary/10 text-foreground font-medium'
                          : 'border-border bg-card text-muted-foreground hover:bg-muted/30'
                      }`}
                    >
                      <input
                        type="radio"
                        name="correctOption"
                        checked={newCorrectOptionId === opt.id}
                        onChange={() => setNewCorrectOptionId(opt.id)}
                        className="text-primary focus:ring-primary"
                      />
                      <span>{opt.text}</span>
                    </label>
                  ))}
                </div>
              </div>

              {keyCorrectionError && (
                <Alert variant="destructive">
                  <AlertCircle className="w-4 h-4" />
                  <AlertDescription className="text-xs">{keyCorrectionError}</AlertDescription>
                </Alert>
              )}

              {keyCorrectionSuccess && (
                <Alert className="border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <AlertDescription className="text-xs">{keyCorrectionSuccess}</AlertDescription>
                </Alert>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedQuestionForCorrection(null)}
                  disabled={isCorrectingKey}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  onClick={handleApplyKeyCorrection}
                  disabled={isCorrectingKey || !newCorrectOptionId}
                  className="gap-2"
                >
                  {isCorrectingKey && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Apply & Recalculate Scores</span>
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
