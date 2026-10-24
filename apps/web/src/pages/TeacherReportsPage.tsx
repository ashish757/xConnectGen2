import * as React from 'react';
import { useSelector } from 'react-redux';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { RootState } from '../store/store';
import {
  useGetTeacherReportLecturesQuery,
  useGetTeacherReportBatchesQuery,
  useGetTeacherReportShortageQuery,
  useGetTeacherReportUnmarkedQuery,
  useGetTeacherReportLateMarkedQuery,
  useListCatalogBatchesQuery,
} from '../api/apiSlice';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { Alert, AlertDescription } from '../components/ui/alert';
import {
  Calendar,
  Filter,
  RefreshCw,
  Users,
  AlertTriangle,
  Clock,
  ArrowLeft,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
} from 'lucide-react';

type TabKey = 'LECTURES' | 'BATCHES' | 'SHORTAGE' | 'UNMARKED' | 'LATE_MARKED';

export function TeacherReportsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const accessToken = useSelector((state: RootState) => state.auth.accessToken);

  // Tab state from query param or default to LECTURES
  const initialTab = (searchParams.get('tab') as TabKey) || 'LECTURES';
  const [activeTab, setActiveTab] = React.useState<TabKey>(initialTab);

  // Filter state
  const [startDate, setStartDate] = React.useState<string>(
    searchParams.get('startDate') || '',
  );
  const [endDate, setEndDate] = React.useState<string>(
    searchParams.get('endDate') || '',
  );
  const [batchId, setBatchId] = React.useState<string>(
    searchParams.get('batchId') || '',
  );
  const [subjectCode, setSubjectCode] = React.useState<string>(
    searchParams.get('subjectCode') || '',
  );
  const [page, setPage] = React.useState<number>(1);
  const [exporting, setExporting] = React.useState<boolean>(false);
  const [exportError, setExportError] = React.useState<string | null>(null);

  // Batches catalog for dropdown
  const { data: batchesCatalog } = useListCatalogBatchesQuery({ pageSize: 100 });

  // Query params object
  const queryParams = React.useMemo(() => {
    return {
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      batchId: batchId || undefined,
      subjectCode: subjectCode.trim() ? subjectCode.trim() : undefined,
      page,
      pageSize: 50,
    };
  }, [startDate, endDate, batchId, subjectCode, page]);

  // Hook queries
  const lecturesQuery = useGetTeacherReportLecturesQuery(queryParams, {
    skip: activeTab !== 'LECTURES',
  });
  const batchesQuery = useGetTeacherReportBatchesQuery(queryParams, {
    skip: activeTab !== 'BATCHES',
  });
  const shortageQuery = useGetTeacherReportShortageQuery(queryParams, {
    skip: activeTab !== 'SHORTAGE',
  });
  const unmarkedQuery = useGetTeacherReportUnmarkedQuery(queryParams, {
    skip: activeTab !== 'UNMARKED',
  });
  const lateMarkedQuery = useGetTeacherReportLateMarkedQuery(queryParams, {
    skip: activeTab !== 'LATE_MARKED',
  });

  // Keep search params synced
  const handleTabChange = (tab: TabKey) => {
    setActiveTab(tab);
    setPage(1);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', tab);
      return next;
    });
  };

  const handleResetFilters = () => {
    setStartDate('');
    setEndDate('');
    setBatchId('');
    setSubjectCode('');
    setPage(1);
  };

  // CSV Export handler
  const handleExportCsv = async () => {
    setExportError(null);
    setExporting(true);
    try {
      const baseUrl = import.meta.env.VITE_API_URL || 'http://localhost:3000';
      const params = new URLSearchParams();
      params.append('reportType', activeTab);
      if (startDate) params.append('startDate', startDate);
      if (endDate) params.append('endDate', endDate);
      if (batchId) params.append('batchId', batchId);
      if (subjectCode.trim()) params.append('subjectCode', subjectCode.trim());

      const url = `${baseUrl}/teacher/reports/export?${params.toString()}`;
      const response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'X-Requested-With': 'xconnect-web',
        },
      });

      if (!response.ok) {
        throw new Error(`Export failed with HTTP status ${response.status}`);
      }

      const blob = await response.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      const contentDisposition = response.headers.get('Content-Disposition');
      let filename = `attendance_${activeTab.toLowerCase()}_report.csv`;
      if (contentDisposition) {
        const match = contentDisposition.match(/filename="?([^"]+)"?/);
        if (match?.[1]) filename = match[1];
      }
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(downloadUrl);
    } catch (err: any) {
      setExportError(err?.message || 'Failed to export CSV report.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Top Navigation */}
      <header className="border-b bg-card/60 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/teacher')}
              className="gap-1.5 text-xs text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Dashboard</span>
            </Button>
            <div className="h-4 w-px bg-border hidden sm:block" />
            <div>
              <h1 className="font-bold text-foreground text-base tracking-tight flex items-center gap-2">
                Faculty Attendance Reports
              </h1>
              <p className="text-[11px] text-muted-foreground">
                Official institutional records, shortage audits & compliance
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              disabled={exporting}
              className="gap-2 text-xs font-semibold shadow-sm text-foreground hover:bg-accent"
              id="export-csv-btn"
            >
              {exporting ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              )}
              <span>{exporting ? 'Generating CSV...' : 'Export Current Report'}</span>
            </Button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {exportError && (
          <Alert variant="destructive">
            <AlertCircle className="w-4 h-4" />
            <AlertDescription>{exportError}</AlertDescription>
          </Alert>
        )}

        {/* Tab Selection */}
        <div className="flex items-center gap-2 border-b overflow-x-auto pb-px">
          <button
            onClick={() => handleTabChange('LECTURES')}
            className={`px-4 py-2.5 text-xs font-semibold rounded-t-lg transition-colors border-b-2 flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'LECTURES'
                ? 'border-primary text-primary bg-primary/5'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <Calendar className="w-4 h-4" />
            <span>Per-Lecture Summaries</span>
          </button>
          <button
            onClick={() => handleTabChange('BATCHES')}
            className={`px-4 py-2.5 text-xs font-semibold rounded-t-lg transition-colors border-b-2 flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'BATCHES'
                ? 'border-primary text-primary bg-primary/5'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Batch & Subject Aggregates</span>
          </button>
          <button
            onClick={() => handleTabChange('SHORTAGE')}
            className={`px-4 py-2.5 text-xs font-semibold rounded-t-lg transition-colors border-b-2 flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'SHORTAGE'
                ? 'border-rose-500 text-rose-600 dark:text-rose-400 bg-rose-500/5'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <AlertTriangle className="w-4 h-4 text-rose-500" />
            <span>Attendance Shortage (&lt;75%)</span>
          </button>
          <button
            onClick={() => handleTabChange('UNMARKED')}
            className={`px-4 py-2.5 text-xs font-semibold rounded-t-lg transition-colors border-b-2 flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'UNMARKED'
                ? 'border-amber-500 text-amber-600 dark:text-amber-400 bg-amber-500/5'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <Clock className="w-4 h-4 text-amber-500" />
            <span>Unmarked Sessions</span>
          </button>
          <button
            onClick={() => handleTabChange('LATE_MARKED')}
            className={`px-4 py-2.5 text-xs font-semibold rounded-t-lg transition-colors border-b-2 flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'LATE_MARKED'
                ? 'border-primary text-primary bg-primary/5'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Late-Marked Audits</span>
          </button>
        </div>

        {/* Filters Panel */}
        <div className="bg-card border rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5" />
              <span>Report Filters</span>
            </div>
            {(startDate || endDate || batchId || subjectCode) && (
              <button
                onClick={handleResetFilters}
                className="text-xs text-primary hover:underline font-medium"
              >
                Clear all filters
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="text-[11px] font-medium text-muted-foreground mb-1 block">
                Start Date (From)
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setPage(1);
                }}
                className="w-full h-9 px-3 rounded-lg border bg-background text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-muted-foreground mb-1 block">
                End Date (To)
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setPage(1);
                }}
                className="w-full h-9 px-3 rounded-lg border bg-background text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-muted-foreground mb-1 block">
                Batch
              </label>
              <select
                value={batchId}
                onChange={(e) => {
                  setBatchId(e.target.value);
                  setPage(1);
                }}
                className="w-full h-9 px-3 rounded-lg border bg-background text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <option value="">All Batches</option>
                {batchesCatalog?.items?.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} ({b.year})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] font-medium text-muted-foreground mb-1 block">
                Subject Code
              </label>
              <input
                type="text"
                placeholder="e.g. CS301"
                value={subjectCode}
                onChange={(e) => {
                  setSubjectCode(e.target.value);
                  setPage(1);
                }}
                className="w-full h-9 px-3 rounded-lg border bg-background text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 uppercase"
              />
            </div>
          </div>
        </div>

        {/* Tab 1: Per-Lecture Summaries */}
        {activeTab === 'LECTURES' && (
          <div className="bg-card border rounded-2xl shadow-sm overflow-hidden">
            {lecturesQuery.isLoading ? (
              <div className="p-12 text-center text-muted-foreground flex flex-col items-center gap-3">
                <RefreshCw className="w-6 h-6 animate-spin text-primary" />
                <span className="text-sm">Loading lecture attendance records...</span>
              </div>
            ) : lecturesQuery.isError ? (
              <div className="p-8 text-center text-rose-500 text-sm">
                Failed to load lecture summaries. Please check filters.
              </div>
            ) : (lecturesQuery.data?.items?.length || 0) === 0 ? (
              <div className="p-12 text-center text-muted-foreground">
                <Calendar className="w-10 h-10 mx-auto text-muted-foreground/40 mb-3" />
                <p className="text-sm font-semibold text-foreground">No lecture records found</p>
                <p className="text-xs mt-1">Try adjusting your date range or filters.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-muted/40 border-b text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                      <th className="py-3 px-4">Date & Period</th>
                      <th className="py-3 px-4">Batch & Sub-Group</th>
                      <th className="py-3 px-4">Subject</th>
                      <th className="py-3 px-4 text-center">Enrolled</th>
                      <th className="py-3 px-4 text-center text-emerald-600 dark:text-emerald-400">Present</th>
                      <th className="py-3 px-4 text-center text-rose-600 dark:text-rose-400">Absent</th>
                      <th className="py-3 px-4 text-center text-amber-600 dark:text-amber-400">Leave</th>
                      <th className="py-3 px-4 text-center text-cyan-600 dark:text-cyan-400">Exempt</th>
                      <th className="py-3 px-4 text-center">Attendance %</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {lecturesQuery.data?.items.map((item) => (
                      <tr key={item.lectureId} className="hover:bg-muted/20 transition-colors">
                        <td className="py-3 px-4 whitespace-nowrap font-medium text-foreground">
                          <div>{item.lectureDate}</div>
                          <span className="text-[10px] text-muted-foreground">
                            Period {item.periodNumber}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="font-semibold text-foreground">{item.batchCode}</span>
                          {item.subGroupKey && item.subGroupKey !== 'ALL' && (
                            <Badge variant="outline" className="ml-2 text-[10px] uppercase font-mono">
                              {item.subGroupKey.replace(/,/g, ' + ')}
                            </Badge>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-foreground">{item.subjectCode}</div>
                          <div className="text-[11px] text-muted-foreground truncate max-w-xs">
                            {item.subjectName}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-center font-medium">{item.totalStudents}</td>
                        <td className="py-3 px-4 text-center font-bold text-emerald-600 dark:text-emerald-400">
                          {item.present}
                        </td>
                        <td className="py-3 px-4 text-center font-bold text-rose-600 dark:text-rose-400">
                          {item.absent}
                        </td>
                        <td className="py-3 px-4 text-center font-medium text-amber-600 dark:text-amber-400">
                          {item.leave}
                        </td>
                        <td className="py-3 px-4 text-center font-medium text-cyan-600 dark:text-cyan-400">
                          {item.exempt}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full font-bold text-[11px] ${
                              item.percentage >= 75
                                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                : 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
                            }`}
                          >
                            {Math.round(item.percentage)}%
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => navigate(`/teacher/attendance/${item.lectureId}`)}
                            className="h-7 text-xs gap-1 text-primary hover:text-primary"
                          >
                            <span>View / Edit</span>
                            <ExternalLink className="w-3 h-3" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Batch & Subject Aggregates */}
        {activeTab === 'BATCHES' && (
          <div className="bg-card border rounded-2xl shadow-sm overflow-hidden">
            {batchesQuery.isLoading ? (
              <div className="p-12 text-center text-muted-foreground flex flex-col items-center gap-3">
                <RefreshCw className="w-6 h-6 animate-spin text-primary" />
                <span className="text-sm">Calculating batch attendance metrics...</span>
              </div>
            ) : batchesQuery.isError ? (
              <div className="p-8 text-center text-rose-500 text-sm">
                Failed to load batch aggregates.
              </div>
            ) : (batchesQuery.data?.items?.length || 0) === 0 ? (
              <div className="p-12 text-center text-muted-foreground">
                <Users className="w-10 h-10 mx-auto text-muted-foreground/40 mb-3" />
                <p className="text-sm font-semibold text-foreground">No batch summaries found</p>
                <p className="text-xs mt-1">Try adjusting your filters.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-muted/40 border-b text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                      <th className="py-3 px-4">Batch</th>
                      <th className="py-3 px-4">Subject</th>
                      <th className="py-3 px-4 text-center">Sessions Marked</th>
                      <th className="py-3 px-4 text-center">Total Headcount</th>
                      <th className="py-3 px-4 text-center text-emerald-600 dark:text-emerald-400">Total Present</th>
                      <th className="py-3 px-4 text-center text-rose-600 dark:text-rose-400">Total Absent</th>
                      <th className="py-3 px-4 text-center text-amber-600 dark:text-amber-400">Leave</th>
                      <th className="py-3 px-4 text-center text-cyan-600 dark:text-cyan-400">Exempt</th>
                      <th className="py-3 px-4 text-center">Avg Attendance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {batchesQuery.data?.items.map((item, idx) => (
                      <tr key={`${item.batchId}-${item.subjectCode}-${idx}`} className="hover:bg-muted/20 transition-colors">
                        <td className="py-3 px-4 font-bold text-foreground">{item.batchCode}</td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-foreground">{item.subjectCode}</div>
                          <div className="text-[11px] text-muted-foreground">{item.subjectName}</div>
                        </td>
                        <td className="py-3 px-4 text-center font-medium">{item.markedLecturesCount}</td>
                        <td className="py-3 px-4 text-center font-medium">{item.totalStudentsCount}</td>
                        <td className="py-3 px-4 text-center font-bold text-emerald-600 dark:text-emerald-400">
                          {item.presentCount}
                        </td>
                        <td className="py-3 px-4 text-center font-bold text-rose-600 dark:text-rose-400">
                          {item.absentCount}
                        </td>
                        <td className="py-3 px-4 text-center font-medium text-amber-600 dark:text-amber-400">
                          {item.leaveCount}
                        </td>
                        <td className="py-3 px-4 text-center font-medium text-cyan-600 dark:text-cyan-400">
                          {item.exemptCount}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full font-bold text-xs ${
                              item.averagePercentage >= 75
                                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                : 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
                            }`}
                          >
                            {Math.round(item.averagePercentage)}%
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Attendance Shortage (<75%) */}
        {activeTab === 'SHORTAGE' && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 p-3 bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900 rounded-xl text-rose-800 dark:text-rose-200 text-xs">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <span>
                Students falling below <strong>75% institutional attendance</strong> threshold in your courses.
              </span>
            </div>

            <div className="bg-card border rounded-2xl shadow-sm overflow-hidden">
              {shortageQuery.isLoading ? (
                <div className="p-12 text-center text-muted-foreground flex flex-col items-center gap-3">
                  <RefreshCw className="w-6 h-6 animate-spin text-rose-500" />
                  <span className="text-sm">Auditing attendance shortage cases...</span>
                </div>
              ) : shortageQuery.isError ? (
                <div className="p-8 text-center text-rose-500 text-sm">
                  Failed to load attendance shortage report.
                </div>
              ) : (shortageQuery.data?.items?.length || 0) === 0 ? (
                <div className="p-12 text-center text-muted-foreground">
                  <CheckCircle2 className="w-10 h-10 mx-auto text-emerald-500/60 mb-3" />
                  <p className="text-sm font-semibold text-foreground">No Attendance Shortage Detected</p>
                  <p className="text-xs mt-1">All enrolled students meet or exceed the 75% requirement.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-muted/40 border-b text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                        <th className="py-3 px-4">Student</th>
                        <th className="py-3 px-4">Admission #</th>
                        <th className="py-3 px-4">Batch</th>
                        <th className="py-3 px-4">Subject</th>
                        <th className="py-3 px-4 text-center">Attended (P)</th>
                        <th className="py-3 px-4 text-center">Absent (A)</th>
                        <th className="py-3 px-4 text-center">Excused (L+E)</th>
                        <th className="py-3 px-4 text-center">Total Sessions</th>
                        <th className="py-3 px-4 text-center">Current %</th>
                        <th className="py-3 px-4 text-center">Deficit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {shortageQuery.data?.items.map((st) => (
                        <tr key={`${st.studentId}-${st.subjectCode}`} className="hover:bg-muted/20 transition-colors">
                          <td className="py-3 px-4 font-semibold text-foreground">{st.studentName}</td>
                          <td className="py-3 px-4 font-mono text-muted-foreground">{st.admissionNumber}</td>
                          <td className="py-3 px-4">{st.batchCode}</td>
                          <td className="py-3 px-4">
                            <span className="font-medium text-foreground">{st.subjectCode}</span>
                            <span className="text-muted-foreground ml-1.5 text-[11px]">({st.subjectName})</span>
                          </td>
                          <td className="py-3 px-4 text-center font-bold text-emerald-600 dark:text-emerald-400">
                            {st.present}
                          </td>
                          <td className="py-3 px-4 text-center font-bold text-rose-600 dark:text-rose-400">
                            {st.absent}
                          </td>
                          <td className="py-3 px-4 text-center text-muted-foreground">
                            {st.leave + st.exempt}
                          </td>
                          <td className="py-3 px-4 text-center font-medium">{st.totalCounted}</td>
                          <td className="py-3 px-4 text-center">
                            <span className="inline-block px-2.5 py-0.5 rounded-full font-bold text-xs bg-rose-500/10 text-rose-700 dark:text-rose-300">
                              {Math.round(st.percentage)}%
                            </span>
                          </td>
                          <td className="py-3 px-4 text-center">
                            <Badge variant="destructive" className="text-[10px] uppercase">
                              &lt; 75% Mandatory
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 4: Unmarked Sessions */}
        {activeTab === 'UNMARKED' && (
          <div className="bg-card border rounded-2xl shadow-sm overflow-hidden">
            {unmarkedQuery.isLoading ? (
              <div className="p-12 text-center text-muted-foreground flex flex-col items-center gap-3">
                <RefreshCw className="w-6 h-6 animate-spin text-amber-500" />
                <span className="text-sm">Fetching unmarked past lectures...</span>
              </div>
            ) : unmarkedQuery.isError ? (
              <div className="p-8 text-center text-rose-500 text-sm">
                Failed to load unmarked lecture records.
              </div>
            ) : (unmarkedQuery.data?.items?.length || 0) === 0 ? (
              <div className="p-12 text-center text-muted-foreground">
                <CheckCircle2 className="w-10 h-10 mx-auto text-emerald-500/60 mb-3" />
                <p className="text-sm font-semibold text-foreground">All Lectures Fully Marked</p>
                <p className="text-xs mt-1">You have no overdue unmarked attendance sessions.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-muted/40 border-b text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Period</th>
                      <th className="py-3 px-4">Batch</th>
                      <th className="py-3 px-4">Sub-Group</th>
                      <th className="py-3 px-4">Subject</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {unmarkedQuery.data?.items.map((item) => (
                      <tr key={item.lectureId} className="hover:bg-muted/20 transition-colors">
                        <td className="py-3 px-4 font-bold text-foreground">{item.lectureDate}</td>
                        <td className="py-3 px-4 font-medium text-foreground">Period {item.periodNumber}</td>
                        <td className="py-3 px-4 font-semibold">{item.batchCode}</td>
                        <td className="py-3 px-4">
                          {item.subGroupKey && item.subGroupKey !== 'ALL' ? (
                            <Badge variant="outline" className="text-[10px] uppercase font-mono">
                              {item.subGroupKey.replace(/,/g, ' + ')}
                            </Badge>
                          ) : (
                            <span className="text-muted-foreground">Entire Batch</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-foreground">{item.subjectCode}</div>
                          <div className="text-[11px] text-muted-foreground">{item.subjectName}</div>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <Button
                            variant="default"
                            size="sm"
                            onClick={() => navigate(`/teacher/attendance/${item.lectureId}`)}
                            className="h-7 text-xs gap-1.5 bg-amber-600 hover:bg-amber-700 text-white"
                          >
                            <span>Mark Attendance</span>
                            <ExternalLink className="w-3 h-3" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Tab 5: Late-Marked Audits */}
        {activeTab === 'LATE_MARKED' && (
          <div className="bg-card border rounded-2xl shadow-sm overflow-hidden">
            {lateMarkedQuery.isLoading ? (
              <div className="p-12 text-center text-muted-foreground flex flex-col items-center gap-3">
                <RefreshCw className="w-6 h-6 animate-spin text-primary" />
                <span className="text-sm">Fetching late-marked audit logs...</span>
              </div>
            ) : lateMarkedQuery.isError ? (
              <div className="p-8 text-center text-rose-500 text-sm">
                Failed to load late-marked audit logs.
              </div>
            ) : (lateMarkedQuery.data?.items?.length || 0) === 0 ? (
              <div className="p-12 text-center text-muted-foreground">
                <CheckCircle2 className="w-10 h-10 mx-auto text-emerald-500/60 mb-3" />
                <p className="text-sm font-semibold text-foreground">No Late Submissions</p>
                <p className="text-xs mt-1">All attendance was marked on the scheduled lecture date.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-muted/40 border-b text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                      <th className="py-3 px-4">Lecture Date</th>
                      <th className="py-3 px-4">Period</th>
                      <th className="py-3 px-4">Batch</th>
                      <th className="py-3 px-4">Subject</th>
                      <th className="py-3 px-4">First Marked At</th>
                      <th className="py-3 px-4 text-center">Delay</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {lateMarkedQuery.data?.items.map((item) => (
                      <tr key={item.lectureId} className="hover:bg-muted/20 transition-colors">
                        <td className="py-3 px-4 font-bold text-foreground">{item.lectureDate}</td>
                        <td className="py-3 px-4 font-medium">Period {item.periodNumber}</td>
                        <td className="py-3 px-4 font-semibold">{item.batchCode}</td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-foreground">{item.subjectCode}</div>
                          <div className="text-[11px] text-muted-foreground">{item.subjectName}</div>
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-muted-foreground">
                          {new Date(item.firstMarkedAt).toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <Badge variant="outline" className="text-amber-600 dark:text-amber-400 font-bold">
                            {item.delayDays} {item.delayDays === 1 ? 'day' : 'days'} late
                          </Badge>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => navigate(`/teacher/attendance/${item.lectureId}`)}
                            className="h-7 text-xs text-primary hover:text-primary gap-1"
                          >
                            <span>Inspect</span>
                            <ExternalLink className="w-3 h-3" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
