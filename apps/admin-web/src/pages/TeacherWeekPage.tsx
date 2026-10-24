import React, { useState, useMemo } from 'react';
import {
  UserCheck,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  Loader2,
  MapPin,
  GraduationCap,
} from 'lucide-react';
import {
  useGetLecturesQuery,
} from '../api/apiSlice';
import {
  LectureStatus,
  type LectureResponse,
  type TeacherOption,
} from '@xconnect/contracts';
import { OverrideModal } from '../components/timetable/OverrideModal';
import { TeacherSelect } from '../components/common/TeacherSelect';
import {
  getSubjectColor,
  DAYS_OF_WEEK,
  DAY_LABELS,
} from '../utils/timetableLayout';

export const TeacherWeekPage: React.FC = () => {
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>('');
  const [selectedTeacher, setSelectedTeacher] = useState<TeacherOption | null>(null);
  const [currentWeekStart, setCurrentWeekStart] = useState<string>(() => {
    // Current Monday in local time YYYY-MM-DD
    const now = new Date();
    const day = now.getDay();
    const diff = now.getDate() - day + (day === 0 ? -6 : 1);
    const monday = new Date(now.getFullYear(), now.getMonth(), diff);
    const y = monday.getFullYear();
    const m = String(monday.getMonth() + 1).padStart(2, '0');
    const d = String(monday.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  });

  const [overrideModal, setOverrideModal] = useState<{
    isOpen: boolean;
    lecture?: LectureResponse | null;
    date: string;
  }>({ isOpen: false, date: '' });

  // Map dates for Monday to Friday
  const weekDates = useMemo(() => {
    const dates: Record<number, string> = {};
    const [y, m, d] = currentWeekStart.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    for (let i = 1; i <= 5; i++) {
      const cy = date.getFullYear();
      const cm = String(date.getMonth() + 1).padStart(2, '0');
      const cd = String(date.getDate()).padStart(2, '0');
      dates[i] = `${cy}-${cm}-${cd}`;
      date.setDate(date.getDate() + 1);
    }
    return dates;
  }, [currentWeekStart]);

  // Calculate Friday of current week
  const currentWeekEnd = useMemo(() => {
    return weekDates[5] || currentWeekStart;
  }, [weekDates, currentWeekStart]);

  const {
    data: lecturesData,
    isLoading: loadingLectures,
    refetch,
  } = useGetLecturesQuery(
    {
      teacherId: selectedTeacherId || undefined,
      fromDate: currentWeekStart,
      toDate: currentWeekEnd,
      pageSize: 100,
    },
    { skip: !selectedTeacherId },
  );

  const handlePrevWeek = () => {
    const [y, m, d] = currentWeekStart.split('-').map(Number);
    const date = new Date(y, m - 1, d - 7);
    const cy = date.getFullYear();
    const cm = String(date.getMonth() + 1).padStart(2, '0');
    const cd = String(date.getDate()).padStart(2, '0');
    setCurrentWeekStart(`${cy}-${cm}-${cd}`);
  };

  const handleNextWeek = () => {
    const [y, m, d] = currentWeekStart.split('-').map(Number);
    const date = new Date(y, m - 1, d + 7);
    const cy = date.getFullYear();
    const cm = String(date.getMonth() + 1).padStart(2, '0');
    const cd = String(date.getDate()).padStart(2, '0');
    setCurrentWeekStart(`${cy}-${cm}-${cd}`);
  };

  // Index lectures by dayOfWeek -> periodNumber
  const weekMatrix = useMemo(() => {
    const map: Record<number, Record<number, LectureResponse[]>> = {
      1: {}, 2: {}, 3: {}, 4: {}, 5: {},
    };

    for (const lec of lecturesData?.items || []) {
      const dateStr = typeof lec.lectureDate === 'string' ? lec.lectureDate.split('T')[0] : '';
      const dayEntry = Object.entries(weekDates).find(([, dStr]) => dStr === dateStr);
      if (dayEntry) {
        const jsDay = Number(dayEntry[0]);
        if (!map[jsDay][lec.periodNumber]) {
          map[jsDay][lec.periodNumber] = [];
        }
        map[jsDay][lec.periodNumber].push(lec);
      }
    }
    return map;
  }, [lecturesData?.items, weekDates]);

  return (
    <div className="space-y-6 max-w-7xl">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-900/60 p-5 rounded-2xl border border-slate-800/80 shadow-xl">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2.5">
            <UserCheck className="w-6 h-6 text-indigo-400" />
            <span>Teacher Weekly View</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            {selectedTeacher ? `Schedule for ${selectedTeacher.name} across all batches and rooms.` : 'Comprehensive schedule of faculty assignments across all batches and rooms.'}
          </p>
        </div>

        {/* Teacher and Week Picker */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-72 sm:w-80">
            <TeacherSelect
              value={selectedTeacherId}
              onChange={(id, t) => {
                setSelectedTeacherId(id);
                setSelectedTeacher(t || null);
              }}
              placeholder="Search & select faculty member..."
            />
          </div>

          <div className="flex items-center gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
            <button
              onClick={handlePrevWeek}
              className="p-1.5 text-slate-400 hover:text-white rounded-lg transition cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-mono font-medium text-slate-300 px-2">
              {currentWeekStart} to {currentWeekEnd}
            </span>
            <button
              onClick={handleNextWeek}
              className="p-1.5 text-slate-400 hover:text-white rounded-lg transition cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Grid or Status States */}
      <div className="bg-slate-900/40 rounded-2xl border border-slate-800/80 overflow-x-auto shadow-2xl p-4">
        {!selectedTeacherId ? (
          <div className="py-20 text-center text-slate-400 text-sm">
            Please select a faculty member above to view their weekly schedule.
          </div>
        ) : loadingLectures ? (
          <div className="py-24 flex flex-col items-center justify-center gap-3 text-slate-400">
            <Loader2 className="w-8 h-8 animate-spin text-indigo-400" />
            <span className="text-sm font-medium">Loading faculty schedule...</span>
          </div>
        ) : (lecturesData?.items?.length || 0) === 0 ? (
          <div className="py-20 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-300">No lectures this week</p>
            <p className="text-xs text-slate-500">
              {selectedTeacher ? selectedTeacher.name : 'Selected teacher'} has no scheduled lectures between {currentWeekStart} and {currentWeekEnd}.
            </p>
          </div>
        ) : (
          <table className="w-full border-collapse min-w-[950px]">
            <thead>
              <tr>
                <th className="w-20 p-3 bg-slate-950 border border-slate-800 text-xs font-bold text-slate-400 uppercase text-center">
                  Period
                </th>
                {DAYS_OF_WEEK.map((d) => (
                  <th
                    key={d}
                    className="p-3 bg-slate-950 border border-slate-800 text-xs font-bold text-slate-200 uppercase text-center"
                  >
                    <div>{DAY_LABELS[d]}</div>
                    <div className="text-[10px] text-slate-500 font-mono font-normal">
                      {weekDates[d]}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((periodNum) => (
                <tr key={periodNum}>
                  <td className="p-3 bg-slate-950/80 border border-slate-800 text-center font-mono font-bold text-xs text-slate-300">
                    P{periodNum}
                  </td>

                  {DAYS_OF_WEEK.map((day) => {
                    const lectures = weekMatrix[day]?.[periodNum] || [];
                    const isCollision = lectures.length > 1;

                    return (
                      <td
                        key={day}
                        className={`p-1.5 border border-slate-800/80 bg-slate-950/40 min-w-[170px] h-24 align-top ${
                          isCollision ? 'bg-rose-950/20 border-rose-500/30' : ''
                        }`}
                      >
                        {isCollision && (
                          <div className="mb-1 p-1 rounded bg-rose-500/20 border border-rose-500/40 text-[9px] font-bold text-rose-300 flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            <span>Schedule Collision ({lectures.length} Lectures)</span>
                          </div>
                        )}

                        <div className="space-y-1.5">
                          {lectures.map((lec) => {
                            const palette = getSubjectColor(lec.subjectCode);
                            const isCancelled =
                              lec.status === LectureStatus.CANCELLED;

                            return (
                              <div
                                key={lec.id}
                                onClick={() =>
                                  setOverrideModal({
                                    isOpen: true,
                                    lecture: lec,
                                    date: weekDates[day],
                                  })
                                }
                                className={`p-2 rounded-xl text-xs cursor-pointer border transition shadow-sm ${
                                  isCancelled
                                    ? 'bg-rose-950/20 border-rose-500/30 text-rose-300 line-through opacity-60'
                                    : `${palette.bg} ${palette.border} hover:scale-[1.01]`
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1 mb-1">
                                  <span className={`px-1.5 py-0.5 rounded font-mono font-bold text-[10px] ${palette.badge}`}>
                                    {lec.subjectCode}
                                  </span>
                                  <span className="flex items-center gap-1 text-[10px] font-mono text-slate-300 font-semibold bg-slate-800 px-1.5 py-0.5 rounded">
                                    <GraduationCap className="w-3 h-3 text-indigo-400" />
                                    <span>{lec.batchCode}</span>
                                  </span>
                                </div>

                                <p className="font-semibold text-slate-200 line-clamp-1 text-[11px]">
                                  {lec.subjectName}
                                </p>

                                {lec.room && (
                                  <div className="mt-1 flex items-center gap-1 text-[10px] text-slate-400">
                                    <MapPin className="w-2.5 h-2.5" />
                                    <span>{lec.room}</span>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Override Modal */}
      {overrideModal.isOpen && overrideModal.lecture && (
        <OverrideModal
          isOpen={overrideModal.isOpen}
          onClose={() => setOverrideModal({ isOpen: false, date: '' })}
          onSuccess={() => refetch()}
          lecture={overrideModal.lecture}
          batchId={overrideModal.lecture.batchId}
          batchCode={overrideModal.lecture.batchCode}
          date={overrideModal.date}
          periodNumber={overrideModal.lecture.periodNumber}
        />
      )}
    </div>
  );
};
