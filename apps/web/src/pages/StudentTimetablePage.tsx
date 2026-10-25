import * as React from 'react';
import {
  useGetStudentTimetableQuery,
  type StudentTimetableWeekLectureItem,
} from '../api/apiSlice';
import { StudentNavbar } from '../components/layout/StudentNavbar';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  GraduationCap,
  RefreshCw,
  AlertCircle,
  Ban,
  CheckCircle2,
  XCircle,
  LayoutGrid,
  List,
  MapPin,
} from 'lucide-react';
import { AttendanceRecordStatus, LectureStatus, SlotKind } from '@xconnect/contracts';

// Helper to format ISO date as YYYY-MM-DD
function formatIsoDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// Helper to get start of week (Monday)
function getMonday(d: Date): Date {
  const date = new Date(d);
  const day = date.getDay();
  const diff = date.getDate() - day + (day === 0 ? -6 : 1);
  date.setDate(diff);
  date.setHours(0, 0, 0, 0);
  return date;
}

const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function StudentTimetablePage() {
  const [currentMonday, setCurrentMonday] = React.useState<Date>(() => getMonday(new Date()));
  const [selectedDayIndex, setSelectedDayIndex] = React.useState<number | null>(() => {
    // Default to today's day of week (0-5 for Mon-Sat), or 0 if Sunday
    const day = new Date().getDay();
    return day === 0 ? 0 : Math.min(day - 1, 5);
  });
  const [desktopViewMode, setDesktopViewMode] = React.useState<'list' | 'grid'>('list');

  // Compute 6 days from Monday to Saturday
  const weekDays = React.useMemo(() => {
    return DAY_NAMES.map((name, index) => {
      const d = new Date(currentMonday);
      d.setDate(d.getDate() + index);
      const dateStr = formatIsoDate(d);
      return {
        name,
        dateStr,
        displayDate: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        shortName: name.slice(0, 3),
        isToday: formatIsoDate(new Date()) === dateStr,
      };
    });
  }, [currentMonday]);

  const weekStartStr = weekDays[0].dateStr;
  const weekEndStr = weekDays[weekDays.length - 1].dateStr;

  const {
    data: timetableData,
    isLoading,
    isFetching,
    refetch,
  } = useGetStudentTimetableQuery({ weekStart: weekStartStr });

  // Navigation handlers
  const handlePrevWeek = () => {
    setCurrentMonday((prev) => {
      const next = new Date(prev);
      next.setDate(next.getDate() - 7);
      return next;
    });
  };

  const handleNextWeek = () => {
    setCurrentMonday((prev) => {
      const next = new Date(prev);
      next.setDate(next.getDate() + 7);
      return next;
    });
  };

  const handleCurrentWeek = () => {
    setCurrentMonday(getMonday(new Date()));
    const day = new Date().getDay();
    setSelectedDayIndex(day === 0 ? 0 : Math.min(day - 1, 5));
  };

  // Group lectures by date string
  const lecturesByDate = React.useMemo(() => {
    const map: Record<string, StudentTimetableWeekLectureItem[]> = {};
    for (const d of weekDays) {
      map[d.dateStr] = [];
    }
    if (timetableData?.lectures) {
      for (const lec of timetableData.lectures) {
        if (!map[lec.date]) {
          map[lec.date] = [];
        }
        map[lec.date].push(lec);
      }
    }

    // Sort lectures by periodNumber ascending
    for (const date in map) {
      map[date].sort((a, b) => a.periodNumber - b.periodNumber);
    }

    return map;
  }, [weekDays, timetableData]);

  // Helper to format start / end times
  const formatTimeRange = (startsAt: string, endsAt: string) => {
    try {
      const s = new Date(startsAt);
      const e = new Date(endsAt);
      const sFormatted = s.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const eFormatted = e.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      return `${sFormatted} – ${eFormatted}`;
    } catch {
      return `${startsAt} – ${endsAt}`;
    }
  };

  const getAttendanceBadge = (status?: AttendanceRecordStatus | null) => {
    if (!status) return null;
    switch (status) {
      case AttendanceRecordStatus.PRESENT:
        return (
          <Badge variant="outline" className="text-[10px] bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 gap-1 font-semibold">
            <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
            <span>Marked Present</span>
          </Badge>
        );
      case AttendanceRecordStatus.ABSENT:
        return (
          <Badge variant="destructive" className="text-[10px] bg-destructive/10 text-destructive border-destructive/30 gap-1 font-semibold">
            <XCircle className="w-3 h-3 text-destructive" />
            <span>Marked Absent</span>
          </Badge>
        );
      case AttendanceRecordStatus.LEAVE:
        return (
          <Badge variant="outline" className="text-[10px] bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30 gap-1 font-semibold">
            <Clock className="w-3 h-3 text-amber-600 dark:text-amber-400" />
            <span>On Leave</span>
          </Badge>
        );
      case AttendanceRecordStatus.EXEMPT:
        return (
          <Badge variant="outline" className="text-[10px] bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-500/30 gap-1 font-semibold">
            <span>Exempt</span>
          </Badge>
        );
      default:
        return null;
    }
  };

  const getSlotKindBadge = (kind: SlotKind, subGroup?: string | null) => {
    let color = 'bg-primary/10 text-primary border-primary/20';
    if (kind === SlotKind.LAB) color = 'bg-purple-500/10 text-purple-700 dark:text-purple-400 border-purple-500/20';

    const groupText = subGroup && subGroup !== 'ALL' ? ` (${subGroup.replace(/,/g, ' + ')})` : '';

    return (
      <Badge variant="outline" className={`text-[10px] uppercase font-semibold ${color}`}>
        {kind}{groupText}
      </Badge>
    );
  };

  // Render Single Lecture Card
  const renderLectureCard = (lec: StudentTimetableWeekLectureItem) => {
    const isCancelled = lec.status === LectureStatus.CANCELLED;

    const blockSize = (lec as any).blockSize || 1;
    const blockIndex = (lec as any).blockIndex || 0;
    const startPeriod = blockIndex > 0 ? lec.periodNumber - (blockIndex - 1) : lec.periodNumber;
    const endPeriod = startPeriod + blockSize - 1;
    const periodLabel =
      blockSize > 1
        ? `Periods ${startPeriod}-${endPeriod} (${blockSize}P)`
        : `Period ${lec.periodNumber}`;
    const rawSection = (lec as any).sectionCode
      ? (lec as any).sectionPartition
        ? `${(lec as any).sectionPartition}:${(lec as any).sectionCode}`
        : (lec as any).sectionCode
      : lec.subGroup;
    const section = rawSection && rawSection !== 'ALL' ? rawSection.replace(/,/g, ' + ') : null;
    const room = (lec as any).roomLabel || (lec as any).room;

    return (
      <div
        key={lec.lectureId}
        className={`p-4 rounded-2xl border-2 bg-card transition-all space-y-3 ${
          isCancelled
            ? 'border-destructive/40 bg-destructive/[0.03]'
            : 'border-border hover:border-primary/50'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-xs font-bold text-primary">
                {periodLabel}
              </span>
              <span className="text-xs text-muted-foreground">•</span>
              <span className="text-xs text-muted-foreground flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {formatTimeRange(lec.startsAt, lec.endsAt)}
              </span>
              {getSlotKindBadge(lec.kind, section)}
              {blockSize > 1 && (
                <Badge variant="outline" className="text-[10px] font-mono bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20">
                  {blockSize}-Period Block
                </Badge>
              )}
            </div>

            <h3 className="text-sm font-bold text-foreground">
              {lec.subjectName}{' '}
              <span className="text-xs font-mono font-normal text-muted-foreground">
                ({lec.subjectCode})
              </span>
            </h3>
          </div>

          <div className="shrink-0 flex flex-col items-end gap-1">
            {isCancelled ? (
              <Badge variant="destructive" className="text-[10px] font-bold gap-1">
                <Ban className="w-3 h-3" />
                <span>Cancelled</span>
              </Badge>
            ) : (
              getAttendanceBadge(lec.attendanceStatus)
            )}
          </div>
        </div>

        {/* Faculty and Room details */}
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground bg-muted/30 px-3 py-2 rounded-xl">
          {lec.teacherName && (
            <div className="flex items-center gap-1.5">
              <GraduationCap className="w-3.5 h-3.5 text-primary shrink-0" />
              <span>Faculty: <strong className="text-foreground">{lec.teacherName}</strong></span>
            </div>
          )}
          {room && (
            <div className="flex items-center gap-1.5 ml-auto">
              <MapPin className="w-3.5 h-3.5 text-primary shrink-0" />
              <span>Room: <strong className="text-foreground">{room}</strong></span>
            </div>
          )}
        </div>

        {/* Cancelled Lecture / Holiday Reason Display */}
        {isCancelled && (
          <div
            role="alert"
            className="p-3 bg-destructive/10 border border-destructive/20 rounded-xl flex items-start gap-2.5 text-xs text-destructive"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-destructive" />
            <div>
              <span className="font-bold">Cancellation / Holiday Notice: </span>
              <span>{lec.cancelReason || 'Lecture cancelled by department/faculty.'}</span>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <StudentNavbar currentTab="timetable" />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6 pb-24 md:pb-6">
        {/* Banner */}
        <div className="bg-gradient-to-r from-sky-500/15 via-sky-500/5 to-transparent p-6 sm:p-8 rounded-3xl border space-y-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 dark:text-sky-400 px-3 py-1 rounded-full bg-sky-500/10">
            <Calendar className="w-3.5 h-3.5" />
            <span>Official Academic Timetable</span>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
                Weekly Class Schedule
              </h1>
              <p className="text-xs sm:text-sm text-muted-foreground max-w-2xl mt-1">
                View your scheduled batch lectures, lab sessions, faculty instructors, and cancellation notices.
              </p>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={() => refetch()}
              className="gap-1.5 text-xs self-start sm:self-auto"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </Button>
          </div>
        </div>

        {/* Week Navigation Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card border-2 border-border rounded-2xl p-4">
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handlePrevWeek}
              aria-label="Previous week"
              className="border-2 border-border"
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleNextWeek}
              aria-label="Next week"
              className="border-2 border-border"
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleCurrentWeek}
              className="text-xs font-bold"
            >
              Current Week
            </Button>
          </div>

          <div className="text-center sm:text-right">
            <div className="text-sm font-bold text-foreground">
              {new Date(weekStartStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
              {' — '}
              {new Date(weekEndStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
            </div>
            <div className="text-[11px] text-muted-foreground font-semibold">
              Monday through Saturday
            </div>
          </div>

          {/* Desktop Toggle (List vs Grid) */}
          <div className="hidden md:flex items-center gap-1 bg-muted/60 p-1 rounded-xl border-2 border-border">
            <button
              onClick={() => setDesktopViewMode('list')}
              className={`p-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                desktopViewMode === 'list'
                  ? 'bg-card text-foreground border border-border font-bold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
              aria-label="List view"
            >
              <List className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setDesktopViewMode('grid')}
              className={`p-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                desktopViewMode === 'grid'
                  ? 'bg-card text-foreground border border-border font-bold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
              aria-label="Grid view"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Day Selector Pills (mobile-first 360px & quick jumping) */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-muted-foreground px-1 flex items-center justify-between">
            <span>Select Day</span>
            {selectedDayIndex !== null && (
              <button
                onClick={() => setSelectedDayIndex(null)}
                className="text-primary hover:underline text-[11px]"
              >
                View all days
              </button>
            )}
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {weekDays.map((day, idx) => {
              const isSelected = selectedDayIndex === idx;
              const count = lecturesByDate[day.dateStr]?.length ?? 0;

              return (
                <button
                  key={day.dateStr}
                  onClick={() => setSelectedDayIndex(isSelected ? null : idx)}
                  className={`p-2.5 rounded-2xl border-2 text-center transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-primary text-primary-foreground border-primary font-bold'
                      : day.isToday
                      ? 'bg-primary/5 border-primary/50 text-foreground font-semibold'
                      : 'bg-card border-border hover:border-foreground/40 text-foreground'
                  }`}
                >
                  <div className="text-xs font-semibold">{day.shortName}</div>
                  <div className={`text-[11px] ${isSelected ? 'text-primary-foreground/90' : 'text-muted-foreground'}`}>
                    {day.displayDate}
                  </div>
                  <div
                    className={`text-[10px] mt-1 font-medium ${
                      isSelected
                        ? 'text-primary-foreground/80'
                        : count > 0
                        ? 'text-primary'
                        : 'text-muted-foreground/60'
                    }`}
                  >
                    {count} {count === 1 ? 'class' : 'classes'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Timetable Contents */}
        {isLoading ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2 text-muted-foreground">
            <RefreshCw className="w-6 h-6 animate-spin text-primary" />
            <span className="text-xs">Loading timetable...</span>
          </div>
        ) : (
          <>
            {/* Narrow Screens & List View (Day-by-Day List) */}
            {(desktopViewMode === 'list' || selectedDayIndex !== null) && (
              <div className="space-y-6">
                {weekDays
                  .filter((_, idx) => selectedDayIndex === null || selectedDayIndex === idx)
                  .map((day) => {
                    const lectures = lecturesByDate[day.dateStr] || [];

                    return (
                      <div key={day.dateStr} className="space-y-3">
                        <div className="flex items-center gap-2 border-b pb-2">
                          <h2 className="text-sm font-bold text-foreground">
                            {day.name}
                          </h2>
                          <span className="text-xs text-muted-foreground">
                            ({day.displayDate})
                          </span>
                          {day.isToday && (
                            <Badge variant="outline" className="text-[10px] bg-primary/10 text-primary border-primary/30">
                              Today
                            </Badge>
                          )}
                          <span className="text-xs text-muted-foreground ml-auto">
                            {lectures.length} {lectures.length === 1 ? 'lecture' : 'lectures'}
                          </span>
                        </div>

                        {lectures.length === 0 ? (
                          <div className="p-4 rounded-2xl bg-card/60 border border-dashed text-xs text-muted-foreground text-center">
                            No scheduled classes on {day.name}.
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                            {lectures.map((lec) => renderLectureCard(lec))}
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            )}

            {/* Desktop Week Grid View (when selectedDayIndex is null and grid view is selected) */}
            {desktopViewMode === 'grid' && selectedDayIndex === null && (
              <div className="hidden md:grid md:grid-cols-6 gap-3 items-start">
                {weekDays.map((day) => {
                  const lectures = lecturesByDate[day.dateStr] || [];

                  return (
                    <div key={day.dateStr} className="space-y-2.5">
                      <div className="text-center p-2 rounded-xl bg-muted/40 border">
                        <div className="text-xs font-bold text-foreground">{day.shortName}</div>
                        <div className="text-[11px] text-muted-foreground">{day.displayDate}</div>
                      </div>

                      <div className="space-y-2.5">
                        {lectures.length === 0 ? (
                          <div className="p-3 text-[11px] text-muted-foreground text-center border border-dashed rounded-xl">
                            No class
                          </div>
                        ) : (
                          lectures.map((lec) => renderLectureCard(lec))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
