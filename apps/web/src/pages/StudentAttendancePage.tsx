import * as React from 'react';
import {
  useGetStudentAttendanceSummaryQuery,
  useGetStudentAttendanceCalendarQuery,
  useGetStudentAttendanceRecordsQuery,
  type StudentAttendanceSummarySubjectItem,
  type StudentAttendanceCalendarDayItem,
  type StudentAttendanceListItem,
} from '../api/apiSlice';
import { StudentNavbar } from '../components/layout/StudentNavbar';
import { BunkCalculator } from '../components/attendance/BunkCalculator';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import {
  CalendarCheck,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Filter,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Clock,
  Layers,
  ListFilter,
  GraduationCap,
  Sparkles,
  Search,
  BookOpen,
} from 'lucide-react';
import { AttendanceRecordStatus } from '@xconnect/contracts';

type AttendanceViewTab = 'summary' | 'calendar' | 'records';

// Helper to format ISO date as YYYY-MM-DD
function formatIsoDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// Helper to format month as YYYY-MM
function formatIsoMonth(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function StudentAttendancePage() {
  const [activeTab, setActiveTab] = React.useState<AttendanceViewTab>('summary');

  // Filter States
  const [semester, setSemester] = React.useState<string>('');
  const [startDate, setStartDate] = React.useState<string>('');
  const [endDate, setEndDate] = React.useState<string>('');
  const [activePreset, setActivePreset] = React.useState<'all' | '30d' | 'month' | 'semester'>('all');

  // Calendar State
  const [currentCalendarDate, setCurrentCalendarDate] = React.useState<Date>(() => new Date());
  const [selectedCalendarDay, setSelectedCalendarDay] = React.useState<StudentAttendanceCalendarDayItem | null>(null);

  // Records List State
  const [recordsSubjectFilter, setRecordsSubjectFilter] = React.useState<string>('');
  const [recordsPage, setRecordsPage] = React.useState<number>(1);

  // Quick Preset Handlers
  const handleApplyPreset = (preset: 'all' | '30d' | 'month' | 'semester') => {
    setActivePreset(preset);
    const today = new Date();
    if (preset === 'all') {
      setStartDate('');
      setEndDate('');
      setSemester('');
    } else if (preset === '30d') {
      const past = new Date(today);
      past.setDate(past.getDate() - 30);
      setStartDate(formatIsoDate(past));
      setEndDate(formatIsoDate(today));
    } else if (preset === 'month') {
      const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
      const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      setStartDate(formatIsoDate(firstDay));
      setEndDate(formatIsoDate(lastDay));
    } else if (preset === 'semester') {
      setSemester('Sem 1');
      setStartDate('');
      setEndDate('');
    }
  };

  // Queries
  const summaryQueryParams = React.useMemo(() => {
    return {
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      semester: semester.trim() ? semester.trim() : undefined,
    };
  }, [startDate, endDate, semester]);

  const {
    data: summaryData,
    isLoading: isSummaryLoading,
    isFetching: isSummaryFetching,
    refetch: refetchSummary,
  } = useGetStudentAttendanceSummaryQuery(summaryQueryParams);

  const monthParam = React.useMemo(() => {
    return formatIsoMonth(currentCalendarDate);
  }, [currentCalendarDate]);

  const {
    data: calendarData,
    isLoading: isCalendarLoading,
    isFetching: isCalendarFetching,
    refetch: refetchCalendar,
  } = useGetStudentAttendanceCalendarQuery(
    { month: monthParam },
    { skip: activeTab !== 'calendar' }
  );

  const recordsQueryParams = React.useMemo(() => {
    return {
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      subjectCode: recordsSubjectFilter.trim() ? recordsSubjectFilter.trim() : undefined,
      page: recordsPage,
      pageSize: 20,
    };
  }, [startDate, endDate, recordsSubjectFilter, recordsPage]);

  const {
    data: recordsData,
    isLoading: isRecordsLoading,
    isFetching: isRecordsFetching,
    refetch: refetchRecords,
  } = useGetStudentAttendanceRecordsQuery(recordsQueryParams, {
    skip: activeTab !== 'records',
  });

  // Calendar Days Grid Calculation
  const calendarDays = React.useMemo(() => {
    const year = currentCalendarDate.getFullYear();
    const month = currentCalendarDate.getMonth();
    const firstDayOfWeek = new Date(year, month, 1).getDay(); // 0 is Sunday
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    // Map day data from API by date string
    const dayMap = new Map<string, StudentAttendanceCalendarDayItem>();
    if (calendarData?.days) {
      for (const d of calendarData.days) {
        dayMap.set(d.date, d);
      }
    }

    const gridCells: Array<{
      dayNumber: number | null;
      dateStr: string | null;
      dayData?: StudentAttendanceCalendarDayItem;
      isToday: boolean;
    }> = [];

    // Empty cells before the 1st
    for (let i = 0; i < firstDayOfWeek; i++) {
      gridCells.push({ dayNumber: null, dateStr: null, isToday: false });
    }

    const todayStr = formatIsoDate(new Date());

    for (let day = 1; day <= daysInMonth; day++) {
      const cellDate = new Date(year, month, day);
      const dateStr = formatIsoDate(cellDate);
      gridCells.push({
        dayNumber: day,
        dateStr,
        dayData: dayMap.get(dateStr),
        isToday: dateStr === todayStr,
      });
    }

    return gridCells;
  }, [currentCalendarDate, calendarData]);

  // Calendar Navigation
  const handlePrevMonth = () => {
    setCurrentCalendarDate((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
    setSelectedCalendarDay(null);
  };

  const handleNextMonth = () => {
    setCurrentCalendarDate((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
    setSelectedCalendarDay(null);
  };

  const handleCurrentMonth = () => {
    setCurrentCalendarDate(new Date());
    setSelectedCalendarDay(null);
  };

  // Helper for status badge styling (colour + text)
  const getStatusBadge = (status: AttendanceRecordStatus) => {
    switch (status) {
      case AttendanceRecordStatus.PRESENT:
        return (
          <Badge
            variant="outline"
            className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 font-semibold gap-1 text-[11px]"
          >
            <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
            <span>Present</span>
          </Badge>
        );
      case AttendanceRecordStatus.ABSENT:
        return (
          <Badge
            variant="destructive"
            className="bg-destructive/10 text-destructive border-destructive/30 font-semibold gap-1 text-[11px]"
          >
            <XCircle className="w-3 h-3 text-destructive" />
            <span>Absent</span>
          </Badge>
        );
      case AttendanceRecordStatus.LEAVE:
        return (
          <Badge
            variant="outline"
            className="bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30 font-semibold gap-1 text-[11px]"
          >
            <Clock className="w-3 h-3 text-amber-600 dark:text-amber-400" />
            <span>Leave</span>
          </Badge>
        );
      case AttendanceRecordStatus.EXEMPT:
        return (
          <Badge
            variant="outline"
            className="bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-500/30 font-semibold gap-1 text-[11px]"
          >
            <Sparkles className="w-3 h-3 text-sky-600 dark:text-sky-400" />
            <span>Exempt</span>
          </Badge>
        );
      default:
        return (
          <Badge variant="outline" className="text-[11px]">
            {status}
          </Badge>
        );
    }
  };

  // Policy threshold check
  const minimumRequired = summaryData?.minimumRequired ?? 75;
  const isOverallBelowMinimum = summaryData?.belowMinimum ?? ((summaryData?.overallPercentage ?? 100) < minimumRequired);

  const overallPresent = React.useMemo(() => {
    return summaryData?.subjects?.reduce((sum, s) => sum + s.present, 0) ?? 0;
  }, [summaryData]);

  const overallTotal = React.useMemo(() => {
    return summaryData?.subjects?.reduce((sum, s) => sum + s.totalCounted, 0) ?? 0;
  }, [summaryData]);

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <StudentNavbar currentTab="attendance" />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6 pb-24 md:pb-6">
        {/* Banner */}
        <div className="bg-gradient-to-r from-emerald-500/15 via-emerald-500/5 to-transparent p-6 sm:p-8 rounded-3xl border space-y-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 px-3 py-1 rounded-full bg-emerald-500/10">
            <CalendarCheck className="w-3.5 h-3.5" />
            <span>Official Attendance System</span>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
                Attendance Tracker
              </h1>
              <p className="text-xs sm:text-sm text-muted-foreground max-w-2xl mt-1">
                Monitor your cumulative lecture attendance, subject-specific quotas, daily calendar logs, and official records.
              </p>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (activeTab === 'summary') refetchSummary();
                else if (activeTab === 'calendar') refetchCalendar();
                else refetchRecords();
              }}
              className="gap-1.5 text-xs self-start sm:self-auto"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSummaryFetching || isCalendarFetching || isRecordsFetching ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </Button>
          </div>
        </div>

        {/* Global Warning Banner if Below Policy Minimum */}
        {summaryData && isOverallBelowMinimum && (
          <div
            role="alert"
            aria-label="Attendance shortage warning"
            className="p-4 sm:p-5 bg-destructive/10 border-2 border-destructive/30 rounded-2xl flex items-start gap-3.5 text-destructive animate-in fade-in"
          >
            <div className="w-10 h-10 rounded-xl bg-destructive/20 text-destructive flex items-center justify-center shrink-0 mt-0.5">
              <AlertTriangle className="w-5 h-5 text-destructive" />
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-bold text-destructive">
                  Attendance Shortage Warning
                </h3>
                <Badge variant="destructive" className="text-[10px] uppercase font-mono">
                  BELOW POLICY MINIMUM ({minimumRequired}%)
                </Badge>
              </div>
              <p className="text-xs text-foreground font-medium">
                Your current attendance of <span className="font-bold text-destructive">{summaryData.overallPercentage}%</span> is below the institutional policy threshold of <span className="font-bold">{minimumRequired}%</span>.
              </p>
              <p className="text-[11px] text-muted-foreground">
                Attendance shortage may prevent you from attempting continuous evaluation quizzes and semester examinations. Please attend scheduled lectures to meet requirement.
              </p>
            </div>
          </div>
        )}

        {/* Filters Section (Date Range & Semester Filter) */}
        <div className="bg-card border-2 border-border rounded-2xl p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-foreground">
              <Filter className="w-4 h-4 text-primary" />
              <span>Filters & Academic Range</span>
            </div>

            {/* Quick Presets */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                onClick={() => handleApplyPreset('all')}
                className={`text-[11px] px-2.5 py-1 rounded-lg font-medium transition-colors ${
                  activePreset === 'all'
                    ? 'bg-primary text-primary-foreground font-semibold'
                    : 'bg-muted/50 text-muted-foreground hover:text-foreground'
                }`}
              >
                All Time
              </button>
              <button
                onClick={() => handleApplyPreset('30d')}
                className={`text-[11px] px-2.5 py-1 rounded-lg font-medium transition-colors ${
                  activePreset === '30d'
                    ? 'bg-primary text-primary-foreground font-semibold'
                    : 'bg-muted/50 text-muted-foreground hover:text-foreground'
                }`}
              >
                Last 30 Days
              </button>
              <button
                onClick={() => handleApplyPreset('month')}
                className={`text-[11px] px-2.5 py-1 rounded-lg font-medium transition-colors ${
                  activePreset === 'month'
                    ? 'bg-primary text-primary-foreground font-semibold'
                    : 'bg-muted/50 text-muted-foreground hover:text-foreground'
                }`}
              >
                This Month
              </button>
              <button
                onClick={() => handleApplyPreset('semester')}
                className={`text-[11px] px-2.5 py-1 rounded-lg font-medium transition-colors ${
                  activePreset === 'semester'
                    ? 'bg-primary text-primary-foreground font-semibold'
                    : 'bg-muted/50 text-muted-foreground hover:text-foreground'
                }`}
              >
                Semester 1
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            {/* Semester Input */}
            <div className="space-y-1">
              <label htmlFor="semester-filter" className="text-[11px] font-semibold text-muted-foreground">
                Semester
              </label>
              <input
                id="semester-filter"
                type="text"
                placeholder="e.g. Sem 1, Sem 2"
                value={semester}
                onChange={(e) => {
                  setSemester(e.target.value);
                  setActivePreset('all');
                }}
                className="w-full px-3 py-1.5 text-xs bg-background border rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/20 text-foreground"
              />
            </div>

            {/* Start Date */}
            <div className="space-y-1">
              <label htmlFor="start-date-filter" className="text-[11px] font-semibold text-muted-foreground">
                From Date
              </label>
              <input
                id="start-date-filter"
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setActivePreset('all');
                }}
                className="w-full px-3 py-1.5 text-xs bg-background border rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/20 text-foreground"
              />
            </div>

            {/* End Date */}
            <div className="space-y-1">
              <label htmlFor="end-date-filter" className="text-[11px] font-semibold text-muted-foreground">
                To Date
              </label>
              <input
                id="end-date-filter"
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setActivePreset('all');
                }}
                className="w-full px-3 py-1.5 text-xs bg-background border rounded-xl focus:outline-none focus:ring-2 focus:ring-primary/20 text-foreground"
              />
            </div>
          </div>

          {(startDate || endDate || semester) && (
            <div className="flex justify-end pt-1">
              <button
                onClick={() => handleApplyPreset('all')}
                className="text-[11px] text-muted-foreground hover:text-destructive transition-colors font-medium"
              >
                Clear all filters
              </button>
            </div>
          )}
        </div>

        {/* View Switcher Tabs (Summary / Calendar / Records) */}
        <div className="flex items-center gap-1.5 bg-muted/60 p-1.5 rounded-2xl border-2 border-border max-w-md">
          <button
            onClick={() => setActiveTab('summary')}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'summary'
                ? 'bg-card text-foreground border border-border'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span>Summary</span>
          </button>

          <button
            onClick={() => setActiveTab('calendar')}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'calendar'
                ? 'bg-card text-foreground border border-border'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <CalendarIcon className="w-3.5 h-3.5 shrink-0" />
            <span>Calendar</span>
          </button>

          <button
            onClick={() => setActiveTab('records')}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'records'
                ? 'bg-card text-foreground border border-border'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <ListFilter className="w-3.5 h-3.5 shrink-0" />
            <span>History</span>
          </button>
        </div>

        {/* TAB 1: SUMMARY VIEW */}
        {activeTab === 'summary' && (
          <div className="space-y-6 animate-in fade-in duration-200">
            {isSummaryLoading ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-muted-foreground">
                <RefreshCw className="w-6 h-6 animate-spin text-primary" />
                <span className="text-xs">Loading attendance summary...</span>
              </div>
            ) : !summaryData ? (
              <div className="py-12 text-center text-xs text-muted-foreground">
                No attendance records found for this period.
              </div>
            ) : (
              <>
                {/* Hero Percentage Card */}
                <div
                  className={`p-6 sm:p-8 rounded-3xl border-2 transition-all ${
                    isOverallBelowMinimum
                      ? 'bg-gradient-to-br from-destructive/15 via-destructive/5 to-transparent border-destructive/50'
                      : 'bg-gradient-to-br from-emerald-500/15 via-emerald-500/5 to-transparent border-emerald-500/50'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                          Cumulative Attendance
                        </span>
                        <Badge
                          variant={isOverallBelowMinimum ? 'destructive' : 'default'}
                          className="text-[10px] font-semibold"
                        >
                          {isOverallBelowMinimum ? 'Shortage Alert' : 'Good Standing'}
                        </Badge>
                      </div>

                      <div className="flex items-baseline gap-3">
                        <span
                          className={`text-5xl sm:text-6xl font-extrabold tracking-tight ${
                            isOverallBelowMinimum ? 'text-destructive' : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {summaryData.overallPercentage}%
                        </span>
                        <span className="text-xs sm:text-sm text-muted-foreground font-medium">
                          overall attendance
                        </span>
                      </div>

                      <div className="text-xs text-muted-foreground flex items-center gap-2">
                        <span>Policy Minimum: <strong className="text-foreground">{minimumRequired}%</strong></span>
                        <span>•</span>
                        <span>
                          {isOverallBelowMinimum
                            ? `${(minimumRequired - summaryData.overallPercentage).toFixed(1)}% below required threshold`
                            : 'Exceeds institutional minimum'}
                        </span>
                      </div>
                    </div>

                    {/* Progress Bar Display */}
                    <div className="w-full sm:w-64 space-y-2">
                      <div className="flex justify-between text-xs font-semibold">
                        <span>Progress</span>
                        <span className={isOverallBelowMinimum ? 'text-destructive' : 'text-emerald-600 dark:text-emerald-400'}>
                          {summaryData.overallPercentage}%
                        </span>
                      </div>
                      <div className="w-full h-3.5 bg-muted rounded-full overflow-hidden p-0.5 border">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            isOverallBelowMinimum ? 'bg-destructive' : 'bg-emerald-500'
                          }`}
                          style={{ width: `${Math.min(100, Math.max(0, summaryData.overallPercentage))}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-[10px] text-muted-foreground font-mono">
                        <span>0%</span>
                        <span className="text-primary font-bold">{minimumRequired}% policy target</span>
                        <span>100%</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Target Attendance & Bunk Margin Planner (Bunk Calculator per PRD & Decisions) */}
                <BunkCalculator
                  overallPresent={overallPresent}
                  overallTotal={overallTotal}
                  policyMinimum={minimumRequired}
                  subjects={summaryData.subjects}
                />

                {/* Per-Subject Attendance Cards */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-primary" />
                      <span>Subject Breakdown ({summaryData.subjects?.length ?? 0})</span>
                    </h2>
                    <span className="text-xs text-muted-foreground">
                      Minimum required: <strong>{minimumRequired}%</strong>
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {summaryData.subjects?.map((sub: StudentAttendanceSummarySubjectItem) => {
                      const isSubBelow = sub.belowMinimum ?? (sub.percentage < minimumRequired);
                      return (
                        <div
                          key={sub.subjectCode}
                          className={`p-5 rounded-2xl border-2 bg-card transition-all space-y-4 ${
                            isSubBelow ? 'border-destructive/60 bg-destructive/[0.02]' : 'border-border hover:border-foreground/30'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="text-xs font-mono font-bold text-primary">
                                {sub.subjectCode}
                              </div>
                              <h3 className="text-sm font-bold text-foreground leading-snug">
                                {sub.subjectName}
                              </h3>
                            </div>

                            <div className="text-right shrink-0">
                              <div
                                className={`text-2xl font-bold tracking-tight ${
                                  isSubBelow ? 'text-destructive' : 'text-emerald-600 dark:text-emerald-400'
                                }`}
                              >
                                {sub.percentage}%
                              </div>
                              {isSubBelow ? (
                                <Badge variant="destructive" className="text-[10px] py-0 px-1.5 font-bold">
                                  Shortage
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="text-[10px] py-0 px-1.5 text-emerald-600 border-emerald-500/30">
                                  Satisfied
                                </Badge>
                              )}
                            </div>
                          </div>

                          {/* Progress bar */}
                          <div className="space-y-1">
                            <div className="w-full h-2 bg-muted rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all ${
                                  isSubBelow ? 'bg-destructive' : 'bg-emerald-500'
                                }`}
                                style={{ width: `${Math.min(100, Math.max(0, sub.percentage))}%` }}
                              />
                            </div>
                          </div>

                          {/* Metrics row */}
                          <div className="grid grid-cols-4 gap-2 pt-1 border-t text-center text-[11px]">
                            <div className="p-1.5 bg-muted/30 rounded-lg">
                              <div className="text-muted-foreground text-[10px]">Present</div>
                              <div className="font-bold text-emerald-600 dark:text-emerald-400">{sub.present}</div>
                            </div>
                            <div className="p-1.5 bg-muted/30 rounded-lg">
                              <div className="text-muted-foreground text-[10px]">Absent</div>
                              <div className="font-bold text-destructive">{sub.absent}</div>
                            </div>
                            <div className="p-1.5 bg-muted/30 rounded-lg">
                              <div className="text-muted-foreground text-[10px]">Leave</div>
                              <div className="font-bold text-amber-600 dark:text-amber-400">{sub.leave}</div>
                            </div>
                            <div className="p-1.5 bg-muted/30 rounded-lg">
                              <div className="text-muted-foreground text-[10px]">Total</div>
                              <div className="font-bold text-foreground">{sub.totalCounted}</div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 2: MONTH CALENDAR VIEW */}
        {activeTab === 'calendar' && (
          <div className="space-y-5 animate-in fade-in duration-200">
            {/* Calendar Controls */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card border-2 border-border rounded-2xl p-4">
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={handlePrevMonth} aria-label="Previous month">
                  <ChevronLeft className="w-4 h-4" />
                </Button>
                <Button variant="outline" size="sm" onClick={handleNextMonth} aria-label="Next month">
                  <ChevronRight className="w-4 h-4" />
                </Button>
                <Button variant="ghost" size="sm" onClick={handleCurrentMonth} className="text-xs">
                  Today
                </Button>
              </div>

              <div className="text-base font-bold text-foreground tracking-tight">
                {currentCalendarDate.toLocaleDateString('en-US', {
                  month: 'long',
                  year: 'numeric',
                })}
              </div>

              {/* Status Legend (Colour + Text for accessibility) */}
              <div className="flex items-center gap-2 flex-wrap text-[11px] text-muted-foreground">
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
                  <span>Present</span>
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-destructive inline-block" />
                  <span>Absent</span>
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" />
                  <span>Leave</span>
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-sky-500 inline-block" />
                  <span>Exempt</span>
                </span>
              </div>
            </div>

            {/* Calendar Grid */}
            {isCalendarLoading ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-muted-foreground">
                <RefreshCw className="w-6 h-6 animate-spin text-primary" />
                <span className="text-xs">Loading calendar data...</span>
              </div>
            ) : (
              <div className="bg-card border-2 border-border rounded-2xl overflow-hidden">
                {/* Day Header Row */}
                <div className="grid grid-cols-7 border-b text-center text-xs font-bold text-muted-foreground py-2.5 bg-muted/20">
                  <span>Sun</span>
                  <span>Mon</span>
                  <span>Tue</span>
                  <span>Wed</span>
                  <span>Thu</span>
                  <span>Fri</span>
                  <span>Sat</span>
                </div>

                {/* Days Grid */}
                <div className="grid grid-cols-7 gap-px bg-border">
                  {calendarDays.map((cell, idx) => {
                    if (cell.dayNumber === null) {
                      return (
                        <div
                          key={`empty-${idx}`}
                          className="min-h-[70px] sm:min-h-[90px] bg-card/40 p-1.5"
                        />
                      );
                    }

                    // Tally status counts for this day
                    const dayLectures = cell.dayData?.lectures || [];
                    const presentCount = dayLectures.filter((l) => l.status === AttendanceRecordStatus.PRESENT).length;
                    const absentCount = dayLectures.filter((l) => l.status === AttendanceRecordStatus.ABSENT).length;
                    const leaveCount = dayLectures.filter((l) => l.status === AttendanceRecordStatus.LEAVE).length;
                    const exemptCount = dayLectures.filter((l) => l.status === AttendanceRecordStatus.EXEMPT).length;

                    const isSelected = selectedCalendarDay?.date === cell.dateStr;

                    return (
                      <div
                        key={cell.dateStr!}
                        onClick={() => {
                          if (cell.dayData && cell.dayData.lectures.length > 0) {
                            setSelectedCalendarDay(cell.dayData);
                          }
                        }}
                        className={`min-h-[70px] sm:min-h-[90px] p-1.5 sm:p-2 bg-card flex flex-col justify-between transition-colors ${
                          dayLectures.length > 0 ? 'cursor-pointer hover:bg-muted/40' : ''
                        } ${isSelected ? 'ring-2 ring-primary ring-inset bg-primary/5' : ''}`}
                      >
                        <div className="flex items-center justify-between">
                          <span
                            className={`text-xs font-semibold ${
                              cell.isToday
                                ? 'w-5 h-5 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-bold'
                                : 'text-foreground'
                            }`}
                          >
                            {cell.dayNumber}
                          </span>
                          {dayLectures.length > 0 && (
                            <span className="text-[10px] text-muted-foreground hidden sm:inline">
                              {dayLectures.length} lec
                            </span>
                          )}
                        </div>

                        {/* Status Badges with TEXT and COLOUR */}
                        <div className="space-y-1 pt-1">
                          {presentCount > 0 && (
                            <div className="flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-500/15 rounded px-1 py-0.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                              <span className="truncate">Present: {presentCount}</span>
                            </div>
                          )}

                          {absentCount > 0 && (
                            <div className="flex items-center gap-1 text-[10px] font-semibold text-destructive bg-destructive/15 rounded px-1 py-0.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-destructive shrink-0" />
                              <span className="truncate">Absent: {absentCount}</span>
                            </div>
                          )}

                          {leaveCount > 0 && (
                            <div className="flex items-center gap-1 text-[10px] font-semibold text-amber-700 dark:text-amber-400 bg-amber-500/15 rounded px-1 py-0.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                              <span className="truncate">Leave: {leaveCount}</span>
                            </div>
                          )}

                          {exemptCount > 0 && (
                            <div className="flex items-center gap-1 text-[10px] font-semibold text-sky-700 dark:text-sky-400 bg-sky-500/15 rounded px-1 py-0.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-sky-500 shrink-0" />
                              <span className="truncate">Exempt: {exemptCount}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Selected Day Details Panel */}
            {selectedCalendarDay && (
              <div className="p-5 bg-card border-2 border-border rounded-2xl space-y-3.5 animate-in fade-in">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-bold text-foreground">
                      Lectures on {new Date(selectedCalendarDay.date).toLocaleDateString('en-US', {
                        weekday: 'long',
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Period breakdown and marked statuses
                    </p>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => setSelectedCalendarDay(null)} className="text-xs">
                    Close
                  </Button>
                </div>

                <div className="divide-y border rounded-xl overflow-hidden bg-background">
                  {selectedCalendarDay.lectures.map((lec) => (
                    <div key={lec.lectureId} className="p-3.5 flex items-center justify-between gap-3 flex-wrap">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono font-bold text-primary">
                            Period {lec.periodNumber}
                          </span>
                          <span className="text-xs text-muted-foreground">•</span>
                          <span className="text-xs font-mono text-muted-foreground">{lec.subjectCode}</span>
                        </div>
                        <div className="text-xs font-bold text-foreground">
                          {lec.subjectName}
                        </div>
                      </div>

                      <div className="shrink-0">
                        {getStatusBadge(lec.status)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: RECORDS LIST VIEW (History by Date with Period, Subject, Status) */}
        {activeTab === 'records' && (
          <div className="space-y-4 animate-in fade-in duration-200">
            {/* Subject Filter Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card border-2 border-border rounded-2xl p-4">
              <div className="flex items-center gap-2 flex-1 max-w-sm">
                <Search className="w-4 h-4 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="Filter by subject code (e.g. CS101)..."
                  value={recordsSubjectFilter}
                  onChange={(e) => {
                    setRecordsSubjectFilter(e.target.value);
                    setRecordsPage(1);
                  }}
                  className="w-full text-xs bg-transparent border-0 focus:outline-none text-foreground placeholder:text-muted-foreground"
                />
              </div>

              <div className="text-xs text-muted-foreground">
                Total Records: <strong>{recordsData?.total ?? 0}</strong>
              </div>
            </div>

            {/* Records List / Table */}
            {isRecordsLoading ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-muted-foreground">
                <RefreshCw className="w-6 h-6 animate-spin text-primary" />
                <span className="text-xs">Loading attendance history...</span>
              </div>
            ) : !recordsData?.items || recordsData.items.length === 0 ? (
              <div className="py-12 text-center text-xs text-muted-foreground bg-card border rounded-2xl">
                No attendance records match your filter criteria.
              </div>
            ) : (
              <div className="space-y-2">
                <div className="bg-card border-2 border-border rounded-2xl overflow-hidden divide-y">
                  {recordsData.items.map((item: StudentAttendanceListItem) => (
                    <div
                      key={item.lectureId}
                      className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-muted/30 transition-colors"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-semibold text-foreground">
                            {new Date(item.date).toLocaleDateString('en-US', {
                              weekday: 'short',
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            })}
                          </span>
                          <span className="text-muted-foreground">•</span>
                          <span className="font-mono text-primary font-bold">
                            Period {item.periodNumber}
                          </span>
                        </div>
                        <div className="text-xs font-bold text-foreground">
                          {item.subjectName}{' '}
                          <span className="text-muted-foreground font-mono font-normal">
                            ({item.subjectCode})
                          </span>
                        </div>
                        {item.teacherName && (
                          <div className="text-[11px] text-muted-foreground flex items-center gap-1">
                            <GraduationCap className="w-3 h-3" />
                            <span>Faculty: {item.teacherName}</span>
                          </div>
                        )}
                      </div>

                      <div className="self-start sm:self-center shrink-0">
                        {getStatusBadge(item.status)}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Pagination */}
                <div className="flex items-center justify-between p-3 bg-card border rounded-2xl text-xs text-muted-foreground">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={recordsPage <= 1}
                    onClick={() => setRecordsPage((p) => Math.max(1, p - 1))}
                    className="text-xs"
                  >
                    Previous
                  </Button>
                  <span>
                    Page {recordsPage} of {Math.max(1, Math.ceil((recordsData.total || 0) / 20))}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={recordsPage >= Math.ceil((recordsData.total || 0) / 20)}
                    onClick={() => setRecordsPage((p) => p + 1)}
                    className="text-xs"
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
