import React, { useState } from 'react';
import {
  HelpCircle,
  Search,
  Eye,
  Loader2,
  Calendar,
  Clock,
  BarChart3,
  Users,
  BookOpen,
  ArrowLeft,
  X,
  Check,
} from 'lucide-react';
import {
  useGetAdminQuizzesQuery,
  useGetAdminQuizQuery,
  useGetAdminQuizResultsQuery,
} from '../api/apiSlice';
import {
  QuizStatus,
  formatAcademicYear,
  type TeacherAttemptDetail,
} from '@xconnect/contracts';


export const AdminQuizzesPage: React.FC = () => {
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [search, setSearch] = useState('');
  const [inspectQuizId, setInspectQuizId] = useState<string | null>(null);

  // Inspector modal tab
  const [activeTab, setActiveTab] = useState<'questions' | 'analytics' | 'submissions'>('questions');
  const [studentAttemptDrill, setStudentAttemptDrill] = useState<TeacherAttemptDetail | null>(null);
  const [submissionSearch, setSubmissionSearch] = useState('');

  const { data: quizzesData, isLoading } = useGetAdminQuizzesQuery({
    status: statusFilter || undefined,
    pageSize: 50,
  });

  const { data: quizDetail, isLoading: loadingQuiz } = useGetAdminQuizQuery(
    inspectQuizId || '',
    { skip: !inspectQuizId },
  );

  const { data: quizResults, isLoading: loadingResults } = useGetAdminQuizResultsQuery(
    inspectQuizId || '',
    { skip: !inspectQuizId },
  );

  const handleOpenInspector = (quizId: string) => {
    setInspectQuizId(quizId);
    setActiveTab('questions');
    setStudentAttemptDrill(null);
    setSubmissionSearch('');
  };

  const handleCloseInspector = () => {
    setInspectQuizId(null);
    setStudentAttemptDrill(null);
  };

  const filteredQuizzes = (quizzesData?.items || []).filter((q) => {
    if (!search.trim()) return true;
    const term = search.toLowerCase();
    return (
      q.title.toLowerCase().includes(term) ||
      q.batchCode.toLowerCase().includes(term) ||
      q.id.toLowerCase().includes(term)
    );
  });

  const filteredAttempts = (quizResults?.attempts || []).filter((att) => {
    if (!submissionSearch.trim()) return true;
    const term = submissionSearch.toLowerCase();
    return (
      att.studentName.toLowerCase().includes(term) ||
      att.admissionNumber.toLowerCase().includes(term) ||
      (att.collegeEmail && att.collegeEmail.toLowerCase().includes(term))
    );
  });

  return (
    <div className="space-y-6 max-w-7xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2.5">
            <HelpCircle className="w-6 h-6 text-indigo-400" />
            <span>Academic Quizzes & Examination Results</span>
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Super Admin oversight of quizzes, question banks, answer keys, and student submission responses college-wide.
          </p>
        </div>
      </div>

      {/* Filter / Search Bar */}
      <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800/80 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search quizzes by title or batch code..."
            className="w-full pl-9 pr-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          />
        </div>

        <div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          >
            <option value="">All Statuses</option>
            <option value={QuizStatus.PUBLISHED}>Published</option>
            <option value={QuizStatus.DRAFT}>Draft</option>
            <option value={QuizStatus.CANCELLED}>Cancelled</option>
          </select>
        </div>
      </div>

      {/* Quizzes Table */}
      <div className="rounded-2xl bg-slate-900/60 border border-slate-800/80 overflow-hidden">
        {isLoading ? (
          <div className="py-16 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
            <span>Loading quizzes...</span>
          </div>
        ) : filteredQuizzes.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-300">
              <thead className="text-xs uppercase bg-slate-950/60 text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-6 py-3.5 font-semibold">Quiz Title</th>
                  <th className="px-6 py-3.5 font-semibold">Target Batch</th>
                  <th className="px-6 py-3.5 font-semibold">Schedule & Duration</th>
                  <th className="px-6 py-3.5 font-semibold">Questions</th>
                  <th className="px-6 py-3.5 font-semibold">Status</th>
                  <th className="px-6 py-3.5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filteredQuizzes.map((quiz) => (
                  <tr
                    key={quiz.id}
                    className="hover:bg-slate-800/30 transition cursor-pointer"
                    onClick={() => handleOpenInspector(quiz.id)}
                  >
                    <td className="px-6 py-4">
                      <div className="font-semibold text-slate-100 flex items-center gap-2">
                        <BookOpen className="w-4 h-4 text-indigo-400 shrink-0" />
                        <span>{quiz.title}</span>
                      </div>
                      <span className="text-[11px] text-slate-500 font-mono">
                        ID: {quiz.id.slice(0, 8)}...
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <div className="text-slate-200 font-medium">{quiz.batchCode}</div>
                      <div className="text-xs text-slate-400">
                        {formatAcademicYear(quiz.batchYear)}
                        {quiz.subGroup ? ` • ${quiz.subGroup}` : ''}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-xs text-slate-400">
                      <div className="flex items-center gap-1.5 text-slate-200 font-medium">
                        <Calendar className="w-3.5 h-3.5 text-slate-400" />
                        <span>{quiz.startsAt ? new Date(quiz.startsAt).toLocaleString() : 'Not scheduled'}</span>
                      </div>
                      <div className="flex items-center gap-1 text-slate-400 mt-0.5">
                        <Clock className="w-3 h-3" />
                        <span>{quiz.durationMinutes ? `${quiz.durationMinutes} mins` : '—'}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className="text-xs px-2.5 py-1 rounded bg-slate-800 text-slate-300 border border-slate-700">
                        {quiz.questionCount ?? 0} Questions
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <span
                        className={`text-xs px-2.5 py-0.5 rounded-full font-medium ${
                          quiz.status === QuizStatus.PUBLISHED
                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                            : quiz.status === QuizStatus.CANCELLED
                            ? 'bg-red-500/10 text-red-400 border border-red-500/20'
                            : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                        }`}
                      >
                        {quiz.derivedState || quiz.status}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => handleOpenInspector(quiz.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600/20 hover:bg-indigo-600 text-indigo-300 hover:text-white border border-indigo-500/30 text-xs font-semibold transition cursor-pointer"
                        title="Inspect Quiz & Submissions"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Inspect</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-16 text-center text-slate-500 text-sm">
            No quizzes found matching criteria.
          </div>
        )}
      </div>

      {/* Quiz Inspector Modal / Drawer */}
      {inspectQuizId && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-6">
          <div className="w-full max-w-4xl bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl relative max-h-[92vh] flex flex-col overflow-hidden">
            {/* Modal Top Bar */}
            <div className="flex items-start justify-between pb-4 border-b border-slate-800 shrink-0">
              <div className="flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-2xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400 shrink-0 mt-0.5">
                  <HelpCircle className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-xl font-bold text-white tracking-tight">
                      {quizDetail?.title || 'Quiz Details'}
                    </h2>
                    <span className="text-xs px-2.5 py-0.5 rounded-full font-semibold uppercase bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                      {quizDetail?.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1 flex flex-wrap items-center gap-3">
                    <span>
                      Batch: <strong className="text-slate-200">{quizDetail?.batchCode}</strong>
                    </span>
                    <span>•</span>
                    <span>
                      Standing:{' '}
                      <strong className="text-indigo-300">
                        {quizDetail?.batchYear ? formatAcademicYear(quizDetail.batchYear) : 'N/A'}
                      </strong>
                    </span>
                    <span>•</span>
                    <span>
                      Duration:{' '}
                      <strong className="text-slate-200">{quizDetail?.durationMinutes} mins</strong>
                    </span>
                  </p>
                </div>
              </div>

              <button
                onClick={handleCloseInspector}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Navigation Tabs */}
            <div className="flex items-center gap-2 pt-3 pb-3 border-b border-slate-800/80 shrink-0">
              <button
                onClick={() => {
                  setActiveTab('questions');
                  setStudentAttemptDrill(null);
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer flex items-center gap-2 ${
                  activeTab === 'questions' && !studentAttemptDrill
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Questions & Answer Keys ({quizDetail?.questions?.length ?? 0})</span>
              </button>

              <button
                onClick={() => {
                  setActiveTab('analytics');
                  setStudentAttemptDrill(null);
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer flex items-center gap-2 ${
                  activeTab === 'analytics' && !studentAttemptDrill
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>Performance Metrics</span>
              </button>

              <button
                onClick={() => {
                  setActiveTab('submissions');
                  setStudentAttemptDrill(null);
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer flex items-center gap-2 ${
                  activeTab === 'submissions' || studentAttemptDrill
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Student Submissions ({quizResults?.attempts?.length ?? 0})</span>
              </button>
            </div>

            {/* Modal Body / Tab Content */}
            <div className="flex-1 overflow-y-auto pt-4 pr-1 space-y-4">
              {loadingQuiz || loadingResults ? (
                <div className="py-20 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
                  <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
                  <span>Loading quiz details and submission analytics...</span>
                </div>
              ) : studentAttemptDrill ? (
                /* Drill-down: Student Response Sheet */
                <div className="space-y-5">
                  <div className="p-4 rounded-2xl bg-indigo-950/30 border border-indigo-500/30 flex items-center justify-between">
                    <div>
                      <button
                        onClick={() => setStudentAttemptDrill(null)}
                        className="inline-flex items-center gap-1.5 text-xs text-indigo-400 hover:text-indigo-300 font-semibold mb-1 cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Back to All Submissions</span>
                      </button>
                      <h3 className="text-base font-bold text-white flex items-center gap-2">
                        <span>{studentAttemptDrill.studentName}</span>
                        <span className="text-xs px-2 py-0.5 rounded font-mono bg-slate-800 text-slate-300">
                          {studentAttemptDrill.admissionNumber}
                        </span>
                      </h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {studentAttemptDrill.collegeEmail || 'No email registered'}
                      </p>
                    </div>

                    <div className="text-right">
                      <div className="text-2xl font-black text-indigo-300">
                        {studentAttemptDrill.score ?? 0} / {studentAttemptDrill.totalQuestions ?? 0}
                      </div>
                      <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                        {studentAttemptDrill.percentage != null
                          ? `${studentAttemptDrill.percentage.toFixed(1)}%`
                          : 'N/A'}
                      </span>
                    </div>
                  </div>

                  {/* Question-by-Question Response Inspector */}
                  <div className="space-y-4">
                    <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                      Question Response Inspection
                    </h4>
                    {quizDetail?.questions?.map((q, idx) => {
                      const resp = studentAttemptDrill.responses?.find(
                        (r) => r.questionId === q.id,
                      );
                      const isCorrect = resp?.isCorrect;
                      const selectedOptionId = resp?.selectedOptionId;

                      return (
                        <div
                          key={q.id}
                          className={`p-4 rounded-2xl border transition ${
                            isCorrect
                              ? 'bg-slate-950/60 border-emerald-500/30'
                              : resp
                              ? 'bg-slate-950/60 border-red-500/30'
                              : 'bg-slate-950/60 border-slate-800/80'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3 mb-2.5">
                            <span className="text-xs font-bold text-indigo-400 shrink-0">
                              Q{idx + 1}.
                            </span>
                            <p className="text-sm text-slate-200 font-medium flex-1">{q.text}</p>
                            <span
                              className={`text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                                isCorrect
                                  ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                                  : resp
                                  ? 'bg-red-500/10 text-red-400 border border-red-500/20'
                                  : 'bg-slate-800 text-slate-400'
                              }`}
                            >
                              {isCorrect ? 'Correct (+1 pt)' : resp ? 'Incorrect (0 pt)' : 'Unanswered'}
                            </span>
                          </div>

                          {/* Options Palette */}
                          <div className="space-y-1.5 pl-6">
                            {q.options?.map((opt) => {
                              const wasSelected = opt.id === selectedOptionId;
                              const isKey = opt.isCorrect;

                              return (
                                <div
                                  key={opt.id}
                                  className={`p-2.5 rounded-xl border text-xs flex items-center justify-between ${
                                    isKey
                                      ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-200 font-medium'
                                      : wasSelected && !isKey
                                      ? 'bg-red-950/30 border-red-500/40 text-red-200'
                                      : 'bg-slate-900/60 border-slate-800/80 text-slate-400'
                                  }`}
                                >
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono text-[11px] text-slate-500">
                                      {String.fromCharCode(65 + (opt.position ?? 0))}.
                                    </span>
                                    <span>{opt.text}</span>
                                  </div>

                                  <div className="flex items-center gap-1.5">
                                    {wasSelected && (
                                      <span
                                        className={`text-[10px] px-2 py-0.5 rounded font-semibold uppercase ${
                                          isKey
                                            ? 'bg-emerald-500/20 text-emerald-300'
                                            : 'bg-red-500/20 text-red-300'
                                        }`}
                                      >
                                        Student Answer
                                      </span>
                                    )}
                                    {isKey && (
                                      <span className="text-[10px] px-2 py-0.5 rounded font-semibold uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                                        <Check className="w-3 h-3" />
                                        <span>Correct Key</span>
                                      </span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : activeTab === 'questions' ? (
                /* Tab 1: Questions & Author Keys */
                <div className="space-y-4">
                  <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
                    <span>
                      Displaying all <strong>{quizDetail?.questions?.length ?? 0} questions</strong> with author answer key markings.
                    </span>
                    <span className="text-emerald-400 font-medium flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" />
                      <span>Author keys marked in emerald</span>
                    </span>
                  </div>

                  {quizDetail?.questions?.map((q, idx) => (
                    <div
                      key={q.id}
                      className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800/80 space-y-3"
                    >
                      <div className="flex items-start gap-2.5">
                        <span className="text-xs font-bold text-indigo-400 shrink-0 mt-0.5">
                          Q{idx + 1}.
                        </span>
                        <p className="text-sm font-medium text-slate-100 flex-1">{q.text}</p>
                      </div>

                      <div className="space-y-1.5 pl-6">
                        {q.options?.map((opt) => (
                          <div
                            key={opt.id}
                            className={`p-2.5 rounded-xl border text-xs flex items-center justify-between ${
                              opt.isCorrect
                                ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-200 font-medium'
                                : 'bg-slate-900/60 border-slate-800/80 text-slate-400'
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[11px] text-slate-500">
                                {String.fromCharCode(65 + (opt.position ?? 0))}.
                              </span>
                              <span>{opt.text}</span>
                            </div>
                            {opt.isCorrect && (
                              <span className="text-[10px] px-2 py-0.5 rounded font-semibold uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                                <Check className="w-3 h-3" />
                                <span>Correct Answer</span>
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : activeTab === 'analytics' ? (
                /* Tab 2: Performance Metrics */
                <div className="space-y-5">
                  {/* KPI Cards */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800">
                      <span className="text-xs text-slate-400">Total Enrolled</span>
                      <p className="text-xl font-bold text-white mt-1">
                        {quizResults?.summary?.totalEnrolled ?? 0}
                      </p>
                    </div>
                    <div className="p-3.5 rounded-xl bg-slate-950/60 border border-indigo-500/30">
                      <span className="text-xs text-indigo-400">Total Submissions</span>
                      <p className="text-xl font-bold text-indigo-300 mt-1">
                        {quizResults?.summary?.totalSubmitted ?? 0}
                      </p>
                    </div>
                    <div className="p-3.5 rounded-xl bg-slate-950/60 border border-emerald-500/30">
                      <span className="text-xs text-emerald-400">Average Score</span>
                      <p className="text-xl font-bold text-emerald-300 mt-1">
                        {quizResults?.summary?.averageScore != null
                          ? quizResults.summary.averageScore.toFixed(1)
                          : '0.0'}
                      </p>
                    </div>
                    <div className="p-3.5 rounded-xl bg-slate-950/60 border border-amber-500/30">
                      <span className="text-xs text-amber-400">High / Low Score</span>
                      <p className="text-xl font-bold text-amber-300 mt-1">
                        {quizResults?.summary?.highestScore ?? 0} /{' '}
                        {quizResults?.summary?.lowestScore ?? 0}
                      </p>
                    </div>
                  </div>

                  {/* Question Accuracy Analysis */}
                  <div>
                    <h3 className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2.5">
                      Question Accuracy & Difficulty Analysis
                    </h3>
                    {quizResults?.questions?.length ? (
                      <div className="rounded-xl border border-slate-800 overflow-hidden bg-slate-950/60">
                        <table className="w-full text-left text-xs text-slate-300">
                          <thead className="bg-slate-950 uppercase text-slate-400 border-b border-slate-800">
                            <tr>
                              <th className="px-4 py-2.5 font-semibold">Q#</th>
                              <th className="px-4 py-2.5 font-semibold">Question Text</th>
                              <th className="px-4 py-2.5 font-semibold">Answered</th>
                              <th className="px-4 py-2.5 font-semibold">Accuracy</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/60">
                            {quizResults.questions.map((q, idx) => (
                              <tr key={q.questionId} className="hover:bg-slate-800/20">
                                <td className="px-4 py-2.5 font-bold text-indigo-400">
                                  Q{idx + 1}
                                </td>
                                <td className="px-4 py-2.5 text-slate-200 font-medium max-w-sm truncate">
                                  {q.text}
                                </td>
                                <td className="px-4 py-2.5 text-slate-400 font-mono">
                                  {q.correctCount} / {q.totalAnswered}
                                </td>
                                <td className="px-4 py-2.5">
                                  <div className="flex items-center gap-2">
                                    <div className="w-24 bg-slate-800 h-2 rounded-full overflow-hidden">
                                      <div
                                        className={`h-full ${
                                          q.accuracyPercentage >= 70
                                            ? 'bg-emerald-500'
                                            : q.accuracyPercentage >= 40
                                            ? 'bg-amber-500'
                                            : 'bg-red-500'
                                        }`}
                                        style={{ width: `${q.accuracyPercentage}%` }}
                                      />
                                    </div>
                                    <span className="font-semibold text-slate-200">
                                      {q.accuracyPercentage.toFixed(0)}%
                                    </span>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500 italic p-4 rounded-xl bg-slate-950 border border-slate-800/80">
                        No submissions recorded for this quiz yet to compute accuracy.
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                /* Tab 3: Student Submissions */
                <div className="space-y-4">
                  {/* Search submissions */}
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={submissionSearch}
                      onChange={(e) => setSubmissionSearch(e.target.value)}
                      placeholder="Search submissions by student name or admission number..."
                      className="w-full pl-8 pr-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-xl text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                    />
                  </div>

                  {filteredAttempts.length ? (
                    <div className="rounded-xl border border-slate-800 overflow-hidden bg-slate-950/60">
                      <table className="w-full text-left text-xs text-slate-300">
                        <thead className="bg-slate-950 uppercase text-slate-400 border-b border-slate-800">
                          <tr>
                            <th className="px-4 py-3 font-semibold">Admission #</th>
                            <th className="px-4 py-3 font-semibold">Student Name</th>
                            <th className="px-4 py-3 font-semibold">Score</th>
                            <th className="px-4 py-3 font-semibold">Status</th>
                            <th className="px-4 py-3 font-semibold text-right">Responses</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60">
                          {filteredAttempts.map((att) => (
                            <tr key={att.studentId} className="hover:bg-slate-800/20">
                              <td className="px-4 py-3 font-mono text-indigo-300 font-semibold">
                                {att.admissionNumber}
                              </td>
                              <td className="px-4 py-3 font-medium text-slate-100">
                                {att.studentName}
                              </td>
                              <td className="px-4 py-3 font-semibold text-slate-200">
                                {att.score != null
                                  ? `${att.score} / ${att.totalQuestions ?? 0}`
                                  : '—'}
                                {att.percentage != null && (
                                  <span className="text-slate-400 text-[11px] ml-1.5">
                                    ({att.percentage.toFixed(0)}%)
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3">
                                <span
                                  className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                                    att.status === 'SUBMITTED'
                                      ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                                      : att.status === 'IN_PROGRESS'
                                      ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                                      : 'bg-slate-800 text-slate-400'
                                  }`}
                                >
                                  {att.status}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-right">
                                {att.status === 'SUBMITTED' ? (
                                  <button
                                    onClick={() => setStudentAttemptDrill(att)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600/20 hover:bg-indigo-600 text-indigo-300 hover:text-white border border-indigo-500/30 text-xs font-semibold transition cursor-pointer"
                                  >
                                    <Eye className="w-3 h-3" />
                                    <span>Drill Down</span>
                                  </button>
                                ) : (
                                  <span className="text-slate-500 text-xs italic">No Answers</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="py-12 text-center text-slate-500 text-xs">
                      No student submissions match this criteria.
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
