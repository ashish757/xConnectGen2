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
  useGetTeachersQuery,
  useGetLecturesQuery,
} from '../api/apiSlice';
import {
  LectureStatus,
  type LectureResponse,
} from '@xconnect/contracts';
import { OverrideModal } from '../components/timetable/OverrideModal';
import {
  getSubjectColor,
  DAYS_OF_WEEK,
  DAY_LABELS,
} from '../utils/timetableLayout';

export const TeacherWeekPage: React.FC = () => {
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>('');
  const [currentWeekStart, setCurrentWeekStart] = useState<string>(() => {
    // Current Monday
    const now = new Date();
    const day = now.getDay();
    const diff = now.getDate() - day + (day === 0 ? -6 : 1);
    const monday = new Date(now.setDate(diff));
    return monday.toISOString().split('T')[0];
  });

  const [overrideModal, setOverrideModal] = useState<{
    isOpen: boolean;
    lecture?: LectureResponse | null;
    date: string;
  }>({ isOpen: false, date: '' });

  const { data: teachersData, isLoading: loadingTeachers } = useGetTeachersQuery({
    pageSize: 200,
  });

  // Calculate Friday of current week
  const currentWeekEnd = useMemo(() => {
    const d = new Date(currentWeekStart);
    d.setDate(d.getDate() + 4);
    return d.toISOString().split('T')[0];
  }, [currentWeekStart]);

  // Set default teacher
  React.useEffect(() => {
    if (!selectedTeacherId && teachersData?.items?.length) {
      setSelectedTeacherId(teachersData.items[0].id);
    }
  }, [selectedTeacherId, teachersData?.items]);

  const {
    data: lecturesData,
    isLoading: loadingLectures,
    refetch,
  } = useGetLecturesQuery(
    {
      teacherId: selectedTeacherId || undefined,
      fromDate: currentWeekStart,
      toDate: currentWeekEnd,
      pageSize: 200,
    },
    { skip: !selectedTeacherId },
  );

  const handlePrevWeek = () => {
    const d = new Date(currentWeekStart);
    d.setDate(d.getDate() - 7);
    setCurrentWeekStart(d.toISOString().split('T')[0]);
  };

  const handleNextWeek = () => {
    const d = new Date(currentWeekStart);
    d.setDate(d.getDate() + 7);
    setCurrentWeekStart(d.toISOString().split('T')[0]);
  };

  // Map dates for Monday to Friday
  const weekDates = useMemo(() => {
    const dates: Record<number, string> = {};
    const d = new Date(currentWeekStart);
    for (let i = 1; i <= 5; i++) {
      dates[i] = d.toISOString().split('T')[0];
      d.setDate(d.getDate() + 1);
    }
    return dates;
  }, [currentWeekStart]);

  // Index lectures by dayOfWeek -> periodNumber
  const weekMatrix = useMemo(() => {
    const map: Record<number, Record<number, LectureResponse[]>> = {
      1: {}, 2: {}, 3: {}, 4: {}, 5: {},
    };

    for (const lec of lecturesData?.items || []) {
      const lecDate = new Date(lec.lectureDate);
      // Map JS day (1=Mon..5=Fri)
      const jsDay = lecDate.getDay();
      if (jsDay >= 1 && jsDay <= 5) {
        if (!map[jsDay][lec.periodNumber]) {
          map[jsDay][lec.periodNumber] = [];
        }
        map[jsDay][lec.periodNumber].push(lec);
      }
    }
    return map;
  }, [lecturesData?.items]);

  const selectedTeacher = teachersData?.items?.find((t) => t.id === selectedTeacherId);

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
          <select
            value={selectedTeacherId}
            onChange={(e) => setSelectedTeacherId(e.target.value)}
            className="px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-indigo-500 cursor-pointer"
          >
            {teachersData?.items?.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.email})
              </option>
            ))}
          </select>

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

      {/* Grid */}
      <div className="bg-slate-900/40 rounded-2xl border border-slate-800/80 overflow-x-auto shadow-2xl p-4">
        {loadingTeachers || loadingLectures ? (
          <div className="py-24 flex flex-col items-center justify-center gap-3 text-slate-400">
            <Loader2 className="w-8 h-8 animate-spin text-indigo-400" />
            <span className="text-sm font-medium">Loading faculty schedule...</span>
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
