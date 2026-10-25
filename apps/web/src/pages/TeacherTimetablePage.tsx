import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { useGetTeacherLecturesRangeQuery } from '../api/apiSlice';
import { AttendanceState, type TeacherLectureItem } from '@xconnect/contracts';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { TeacherNavbar } from '../components/layout/TeacherNavbar';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  MapPin,
  Users,
  ExternalLink,
  Grid3X3,
  List,
} from 'lucide-react';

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

export function TeacherTimetablePage() {
  const navigate = useNavigate();

  // Current week state
  const [currentMonday, setCurrentMonday] = React.useState<Date>(() => getMonday(new Date()));
  const [viewMode, setViewMode] = React.useState<'grid' | 'list'>('grid');

  // Compute 6 days from Monday to Saturday
  const weekDays = React.useMemo(() => {
    return DAY_NAMES.map((name, index) => {
      const d = new Date(currentMonday);
      d.setDate(d.getDate() + index);
      return {
        name,
        dateStr: formatIsoDate(d),
        displayDate: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        isToday: formatIsoDate(new Date()) === formatIsoDate(d),
      };
    });
  }, [currentMonday]);

  const todayDateStr = React.useMemo(() => formatIsoDate(new Date()), []);
  const fromDate = weekDays[0].dateStr;
  const toDate = weekDays[weekDays.length - 1].dateStr;

  const { data: lectures, isLoading, isError, refetch } = useGetTeacherLecturesRangeQuery(
    {
      fromDate,
      toDate,
    },
    { refetchOnMountOrArgChange: true },
  );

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
  };

  // Group lectures by dateStr (exclude CANCELLED lectures)
  const lecturesByDate = React.useMemo(() => {
    const map: Record<string, TeacherLectureItem[]> = {};
    for (const day of weekDays) {
      map[day.dateStr] = [];
    }
    if (Array.isArray(lectures)) {
      for (const lec of lectures) {
        if (lec.status === 'CANCELLED') continue;
        if (!map[lec.lectureDate]) {
          map[lec.lectureDate] = [];
        }
        map[lec.lectureDate].push(lec);
      }
      // Sort each day's lectures by periodNumber
      for (const dateKey of Object.keys(map)) {
        map[dateKey].sort((a, b) => a.periodNumber - b.periodNumber);
      }
    }
    return map;
  }, [weekDays, lectures]);

  // Saturday should only be shown if there is at least one scheduled class on Saturday
  const visibleWeekDays = React.useMemo(() => {
    const saturday = weekDays.find((d) => d.name === 'Saturday');
    const hasSaturdayLectures = saturday && (lecturesByDate[saturday.dateStr]?.length || 0) > 0;
    if (hasSaturdayLectures) {
      return weekDays;
    }
    return weekDays.filter((d) => d.name !== 'Saturday');
  }, [weekDays, lecturesByDate]);

  // Determine periods list (e.g. 1 through 8)
  const periods = [1, 2, 3, 4, 5, 6, 7, 8];

  const getAttendanceBadge = (lecture: TeacherLectureItem) => {
    if (lecture.attendanceState === AttendanceState.LOCKED) {
      return (
        <Badge variant="outline" className="bg-muted text-muted-foreground text-[10px]">
          Locked
        </Badge>
      );
    }
    if (lecture.attendanceState === AttendanceState.MARKED_EDITABLE) {
      return (
        <Badge variant="outline" className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-300 text-[10px]">
          Marked
        </Badge>
      );
    }
    return (
      <Badge variant="outline" className="bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-300 text-[10px]">
        Unmarked
      </Badge>
    );
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Top Persistent Navigation */}
      <TeacherNavbar currentTab="timetable" />

      {/* Page Title & View Controls Banner */}
      <div className="border-b bg-card/40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-extrabold text-foreground text-xl sm:text-2xl tracking-tight flex items-center gap-2">
              Faculty Weekly Timetable
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              Your assigned lecture schedule & quick attendance marking
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center border rounded-xl p-0.5 bg-muted/40">
              <Button
                variant={viewMode === 'grid' ? 'secondary' : 'ghost'}
                size="sm"
                onClick={() => setViewMode('grid')}
                className="h-7 px-2.5 text-xs gap-1.5"
              >
                <Grid3X3 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Grid</span>
              </Button>
              <Button
                variant={viewMode === 'list' ? 'secondary' : 'ghost'}
                size="sm"
                onClick={() => setViewMode('list')}
                className="h-7 px-2.5 text-xs gap-1.5"
              >
                <List className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">List</span>
              </Button>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => refetch()}
              className="h-8 px-2.5 text-xs text-muted-foreground"
              aria-label="Refresh timetable"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      </div>

      {/* Week Navigation Toolbar */}
      <div className="border-b bg-card/30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Button
              id="prev-week-btn"
              variant="outline"
              size="sm"
              onClick={handlePrevWeek}
              className="h-8 w-8 p-0"
              aria-label="Previous week"
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <Button
              id="current-week-btn"
              variant="outline"
              size="sm"
              onClick={handleCurrentWeek}
              className="h-8 px-3 text-xs font-medium"
            >
              This Week
            </Button>
            <Button
              id="next-week-btn"
              variant="outline"
              size="sm"
              onClick={handleNextWeek}
              className="h-8 w-8 p-0"
              aria-label="Next week"
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
            <div className="text-xs font-semibold text-foreground ml-2 flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-primary" />
              <span>
                {visibleWeekDays[0].displayDate} — {visibleWeekDays[visibleWeekDays.length - 1].displayDate},{' '}
                {currentMonday.getFullYear()}
              </span>
            </div>
          </div>

          <div className="text-xs text-muted-foreground flex items-center gap-4">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
              <span>Unmarked</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
              <span>Marked</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-muted-foreground" />
              <span>Locked</span>
            </span>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {isLoading ? (
          <div className="p-16 text-center text-muted-foreground flex flex-col items-center gap-3">
            <RefreshCw className="w-7 h-7 animate-spin text-primary" />
            <span className="text-sm font-medium">Loading weekly lecture schedule...</span>
          </div>
        ) : isError ? (
          <div className="p-12 text-center text-rose-500 text-sm">
            Failed to load timetable for selected week.
          </div>
        ) : viewMode === 'grid' ? (
          /* Grid View */
          <div className="border-2 border-border rounded-2xl bg-card overflow-x-auto">
            <div className="min-w-[840px]">
              {/* Day Headers */}
              <div
                style={{ gridTemplateColumns: `80px repeat(${visibleWeekDays.length}, minmax(0, 1fr))` }}
                className="grid border-b bg-muted/40 text-xs font-semibold text-muted-foreground"
              >
                <div className="py-3 px-3 text-center border-r uppercase tracking-wider text-[11px]">
                  Period
                </div>
                {visibleWeekDays.map((d) => (
                  <div
                    key={d.dateStr}
                    className={`py-3 px-3 text-center border-r last:border-r-0 ${
                      d.isToday ? 'bg-primary/10 text-primary font-bold' : ''
                    }`}
                  >
                    <div>{d.name}</div>
                    <div className="text-[10px] font-normal text-muted-foreground">{d.displayDate}</div>
                  </div>
                ))}
              </div>

              {/* Periods rows */}
              <div className="divide-y divide-border">
                {periods.map((periodNum) => (
                  <div
                    key={periodNum}
                    style={{ gridTemplateColumns: `80px repeat(${visibleWeekDays.length}, minmax(0, 1fr))` }}
                    className="grid min-h-[90px]"
                  >
                    {/* Period label column */}
                    <div className="py-3 px-2 text-center border-r bg-muted/20 flex flex-col justify-center items-center">
                      <span className="text-xs font-bold text-foreground">P{periodNum}</span>
                      <span className="text-[10px] text-muted-foreground">Period {periodNum}</span>
                    </div>

                    {/* Day columns */}
                    {visibleWeekDays.map((d) => {
                      const dayLectures = lecturesByDate[d.dateStr] || [];
                      const matchingLectures = dayLectures.filter(
                        (lec) => lec.periodNumber === periodNum,
                      );

                      return (
                        <div
                          key={`${d.dateStr}-${periodNum}`}
                          className={`p-2 border-r last:border-r-0 flex flex-col gap-1.5 justify-center ${
                            d.isToday ? 'bg-primary/[0.02]' : ''
                          }`}
                        >
                          {matchingLectures.length === 0 ? (
                            <div className="h-full flex items-center justify-center text-[11px] text-muted-foreground/30">
                              —
                            </div>
                          ) : (
                            matchingLectures.map((lec) => {
                              const blockSize = (lec as any).blockSize || 1;
                              const blockIndex = (lec as any).blockIndex || 0;
                              const startPeriod = blockIndex > 0 ? lec.periodNumber - (blockIndex - 1) : lec.periodNumber;
                              const endPeriod = startPeriod + blockSize - 1;
                              const rawSection = (lec as any).sectionCode
                                ? (lec as any).sectionPartition
                                  ? `${(lec as any).sectionPartition}:${(lec as any).sectionCode}`
                                  : (lec as any).sectionCode
                                : lec.subGroupKey;
                              const section = rawSection && rawSection !== 'ALL' ? rawSection.replace(/,/g, ' + ') : null;
                              const room = (lec as any).roomLabel || lec.room;
                              const isFuture = lec.lectureDate > todayDateStr;

                              return (
                                <button
                                  key={lec.id}
                                  onClick={isFuture ? undefined : () => navigate(`/teacher/attendance/${lec.id}`)}
                                  disabled={isFuture}
                                  title={isFuture ? 'Attendance cannot be marked for future schedules' : undefined}
                                  className={`w-full text-left p-2 rounded-xl border-2 transition-all ${
                                    isFuture
                                      ? 'border-border/60 bg-card/60 opacity-80 cursor-default'
                                      : 'border-border/80 bg-card hover:bg-accent hover:border-primary/60 transition-all group cursor-pointer'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1 mb-1">
                                    <div className="flex items-center gap-1">
                                      <span className="font-bold text-xs text-foreground group-hover:text-primary transition-colors">
                                        {lec.subjectCode}
                                      </span>
                                      {blockSize > 1 && (
                                        <span className="text-[9px] font-mono px-1 py-0.2 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30">
                                          P{startPeriod}-P{endPeriod}
                                        </span>
                                      )}
                                    </div>
                                    {getAttendanceBadge(lec)}
                                  </div>
                                  <div className="text-[11px] text-foreground/80 font-medium truncate">
                                    {lec.batchCode}
                                    {section && (
                                      <span className="ml-1 text-[10px] px-1 py-0.2 rounded bg-muted text-muted-foreground uppercase font-bold font-mono">
                                        {section}
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center justify-between text-[10px] text-muted-foreground mt-1">
                                    <span className="flex items-center gap-1">
                                      <MapPin className="w-2.5 h-2.5" />
                                      <span>{room || 'Room TBA'}</span>
                                    </span>
                                    {!isFuture && (
                                      <span className="flex items-center gap-0.5 text-primary opacity-0 group-hover:opacity-100 transition-opacity">
                                        Mark &rarr;
                                      </span>
                                    )}
                                  </div>
                                </button>
                              );
                            })
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          /* List View for Mobile / Compact */
          <div className="space-y-4">
            {visibleWeekDays.map((d) => {
              const dayLectures = lecturesByDate[d.dateStr] || [];
              return (
                <div key={d.dateStr} className="border-2 border-border rounded-2xl bg-card overflow-hidden">
                  <div
                    className={`px-4 py-3 border-b flex items-center justify-between ${
                      d.isToday ? 'bg-primary/10' : 'bg-muted/30'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-foreground">{d.name}</span>
                      <span className="text-xs text-muted-foreground">{d.displayDate}</span>
                      {d.isToday && (
                        <Badge variant="default" className="text-[10px] bg-primary">
                          Today
                        </Badge>
                      )}
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {dayLectures.length} {dayLectures.length === 1 ? 'lecture' : 'lectures'}
                    </span>
                  </div>

                  {dayLectures.length === 0 ? (
                    <div className="p-6 text-center text-xs text-muted-foreground">
                      No scheduled sessions for this day.
                    </div>
                  ) : (
                    <div className="divide-y divide-border">
                      {dayLectures.map((lec) => {
                        const blockSize = (lec as any).blockSize || 1;
                        const blockIndex = (lec as any).blockIndex || 0;
                        const startPeriod = blockIndex > 0 ? lec.periodNumber - (blockIndex - 1) : lec.periodNumber;
                        const endPeriod = startPeriod + blockSize - 1;
                        const rawSection = (lec as any).sectionCode
                          ? (lec as any).sectionPartition
                            ? `${(lec as any).sectionPartition}:${(lec as any).sectionCode}`
                            : (lec as any).sectionCode
                          : lec.subGroupKey;
                        const section = rawSection && rawSection !== 'ALL' ? rawSection.replace(/,/g, ' + ') : null;
                        const room = (lec as any).roomLabel || lec.room;

                        const isFuture = lec.lectureDate > todayDateStr;

                        return (
                          <div
                            key={lec.id}
                            className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-muted/10 transition-colors"
                          >
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <Badge variant="outline" className="text-xs font-mono">
                                  {blockSize > 1
                                    ? `Periods ${startPeriod}-${endPeriod} (${blockSize}P)`
                                    : `Period ${lec.periodNumber}`}
                                </Badge>
                                <span className="font-bold text-sm text-foreground">
                                  {lec.subjectCode} - {lec.subjectName}
                                </span>
                                {getAttendanceBadge(lec)}
                              </div>
                              <div className="flex items-center gap-4 text-xs text-muted-foreground">
                                <span className="flex items-center gap-1 font-medium text-foreground">
                                  <Users className="w-3.5 h-3.5 text-muted-foreground" />
                                  <span>{lec.batchCode}</span>
                                  {section && (
                                    <Badge variant="outline" className="ml-1 text-[10px] uppercase font-mono">
                                      {section}
                                    </Badge>
                                  )}
                                </span>
                                <span className="flex items-center gap-1">
                                  <MapPin className="w-3.5 h-3.5" />
                                  <span>{room || 'TBA'}</span>
                                </span>
                              </div>
                            </div>

                            <Button
                              variant={isFuture ? 'outline' : 'default'}
                              size="sm"
                              disabled={isFuture}
                              onClick={isFuture ? undefined : () => navigate(`/teacher/attendance/${lec.id}`)}
                              title={isFuture ? 'Attendance cannot be marked for future schedules' : undefined}
                              className={`gap-1.5 text-xs ${isFuture ? 'opacity-60 cursor-default' : 'border border-primary/40'}`}
                            >
                              <span>{isFuture ? 'Future Schedule' : 'Mark / View'}</span>
                              {!isFuture && <ExternalLink className="w-3 h-3" />}
                            </Button>
                          </div>
                        );
                    })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
