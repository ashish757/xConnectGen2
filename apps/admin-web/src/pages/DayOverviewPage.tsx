import React, { useState, useMemo } from 'react';
import {
  Calendar,
  Filter,
  Sparkles,
  Loader2,
  User,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import {
  useGetBatchesQuery,
  useGetDepartmentsQuery,
  useGetLecturesQuery,
  useGetBatchGroupsQuery,
  useGenerateLecturesRangeMutation,
  useGetDaySettingsQuery,
  useGetTimetablesQuery,
} from '../api/apiSlice';
import {
  LectureStatus,
  LectureSource,
  TimetableStatus,
  calculateAllPeriodTimes,
  DEFAULT_DAY_SETTINGS,
  type LectureResponse,
  type BatchResponse,
  type TimetableResponse,
} from '@xconnect/contracts';
import { OverrideModal } from '../components/timetable/OverrideModal';
import { getSubjectColor, getBatchGroupName } from '../utils/timetableLayout';

export const DayOverviewPage: React.FC = () => {
  const [selectedDate, setSelectedDate] = useState<string>(
    new Date().toISOString().split('T')[0],
  );

  // Filters
  const [batchGroupFilter, setBatchGroupFilter] = useState<string>('ALL');
  const [yearFilter, setYearFilter] = useState<string>('ALL');
  const [departmentFilter, setDepartmentFilter] = useState<string>('ALL');

  // Override Modal
  const [overrideModal, setOverrideModal] = useState<{
    isOpen: boolean;
    lecture?: LectureResponse | null;
    batchId?: string;
    batchCode?: string;
    periodNumber?: number;
  }>({ isOpen: false });

  // Generate Lectures Range Modal
  const [genRangeModalOpen, setGenRangeModalOpen] = useState(false);
  const [genFromDate, setGenFromDate] = useState(selectedDate);
  const [genToDate, setGenToDate] = useState(selectedDate);
  const [genSuccessMsg, setGenSuccessMsg] = useState<string | null>(null);
  const [genErrorMsg, setGenErrorMsg] = useState<string | null>(null);

  const { data: batchesData, isLoading: loadingBatches } = useGetBatchesQuery({
    pageSize: 100,
  });
  const { data: batchGroupsData } = useGetBatchGroupsQuery();
  const { data: deptsData } = useGetDepartmentsQuery({ pageSize: 100 });
  const {
    data: lecturesData,
    isLoading: loadingLectures,
    refetch: refetchLectures,
  } = useGetLecturesQuery({
    date: selectedDate,
    pageSize: 500,
  });

  const { data: daySettings } = useGetDaySettingsQuery();
  const { data: activeTimetablesData } = useGetTimetablesQuery({
    status: TimetableStatus.ACTIVE,
    pageSize: 200,
  });

  const activeTimetablesMap = useMemo(() => {
    const map = new Map<string, TimetableResponse>();
    if (activeTimetablesData?.items) {
      for (const t of activeTimetablesData.items) {
        map.set(t.batchId, t);
      }
    }
    return map;
  }, [activeTimetablesData?.items]);

  const [generateRange, { isLoading: isGenerating }] = useGenerateLecturesRangeMutation();

  const handlePrevDay = () => {
    const d = new Date(selectedDate);
    d.setDate(d.getDate() - 1);
    setSelectedDate(d.toISOString().split('T')[0]);
  };

  const handleNextDay = () => {
    const d = new Date(selectedDate);
    d.setDate(d.getDate() + 1);
    setSelectedDate(d.toISOString().split('T')[0]);
  };

  // Filter batches
  const filteredBatches = useMemo(() => {
    let list = batchesData?.items || [];
    if (batchGroupFilter !== 'ALL') {
      list = list.filter((b) => {
        const bgName = getBatchGroupName(b.batchGroup);
        return b.batchGroupId === batchGroupFilter || bgName === batchGroupFilter;
      });
    }
    if (yearFilter !== 'ALL') {
      list = list.filter((b) => b.year === Number(yearFilter));
    }
    if (departmentFilter !== 'ALL') {
      list = list.filter((b) => b.departmentId === departmentFilter);
    }
    return list;
  }, [batchesData?.items, batchGroupFilter, yearFilter, departmentFilter]);

  // Index lectures by batchId -> periodNumber
  const lectureMatrix = useMemo(() => {
    const map: Record<string, Record<number, LectureResponse[]>> = {};
    for (const lec of lecturesData?.items || []) {
      if (!map[lec.batchId]) {
        map[lec.batchId] = {};
      }
      if (!map[lec.batchId][lec.periodNumber]) {
        map[lec.batchId][lec.periodNumber] = [];
      }
      map[lec.batchId][lec.periodNumber].push(lec);
    }
    return map;
  }, [lecturesData?.items]);

  const handleCellClick = (batch: BatchResponse, periodNumber: number, existingLecture?: LectureResponse) => {
    setOverrideModal({
      isOpen: true,
      lecture: existingLecture || null,
      batchId: batch.id,
      batchCode: batch.code,
      periodNumber,
    });
  };

  const handleGenerateRangeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenErrorMsg(null);
    setGenSuccessMsg(null);

    try {
      const res = await generateRange({
        fromDate: genFromDate,
        toDate: genToDate,
      }).unwrap();

      setGenSuccessMsg(
        `Generated ${res.createdCount} lectures successfully across active timetables!`,
      );
      refetchLectures();
    } catch (err: any) {
      setGenErrorMsg(
        err?.data?.message || err?.message || 'Failed to generate lecture range.',
      );
    }
  };

  return (
    <div className="space-y-6 max-w-[1600px]">
      {/* Top Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-slate-900/60 p-5 rounded-2xl border border-slate-800/80 shadow-xl">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2.5">
            <Calendar className="w-6 h-6 text-indigo-400" />
            <span>College Day Overview</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Real-time multi-batch master schedule matrix across all college divisions.
          </p>
        </div>

        {/* Date Selector Controls */}
        <div className="flex items-center gap-2">
          <button
            onClick={handlePrevDay}
            className="p-2 rounded-xl bg-slate-950 border border-slate-800 text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="px-3.5 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono text-white focus:outline-none focus:border-indigo-500 cursor-pointer"
          />
          <button
            onClick={handleNextDay}
            className="p-2 rounded-xl bg-slate-950 border border-slate-800 text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          <button
            onClick={() => setGenRangeModalOpen(true)}
            className="ml-2 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-xl shadow-lg shadow-indigo-600/20 transition flex items-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Generate Lectures</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3 bg-slate-900/40 p-3.5 rounded-2xl border border-slate-800/80 text-xs">
        <div className="flex items-center gap-2 text-slate-400">
          <Filter className="w-4 h-4" />
          <span className="font-semibold uppercase tracking-wider">Filters:</span>
        </div>

        {/* Batch Group Filter */}
        <div className="flex flex-wrap items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
          <button
            onClick={() => setBatchGroupFilter('ALL')}
            className={`px-3 py-1 rounded-lg font-medium transition cursor-pointer ${
              batchGroupFilter === 'ALL'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            All Groups
          </button>
          {batchGroupsData?.items?.map((bg) => (
            <button
              key={bg.id}
              onClick={() => setBatchGroupFilter(bg.id)}
              className={`px-3 py-1 rounded-lg font-medium transition cursor-pointer ${
                batchGroupFilter === bg.id
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {bg.name}
            </button>
          ))}
        </div>

        {/* Year Filter */}
        <select
          value={yearFilter}
          onChange={(e) => setYearFilter(e.target.value)}
          className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 cursor-pointer"
        >
          <option value="ALL">All Years</option>
          <option value="1">Year 1</option>
          <option value="2">Year 2</option>
          <option value="3">Year 3</option>
          <option value="4">Year 4</option>
        </select>

        {/* Department Filter */}
        <select
          value={departmentFilter}
          onChange={(e) => setDepartmentFilter(e.target.value)}
          className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 cursor-pointer"
        >
          <option value="ALL">All Departments</option>
          {deptsData?.items?.map((d) => (
            <option key={d.id} value={d.id}>
              {d.code} - {d.name}
            </option>
          ))}
        </select>

        <span className="text-slate-500 ml-auto font-mono">
          Showing {filteredBatches.length} Batches
        </span>
      </div>

      {/* Matrix Table */}
      <div className="bg-slate-900/40 rounded-2xl border border-slate-800/80 overflow-x-auto shadow-2xl">
        {loadingBatches || loadingLectures ? (
          <div className="py-24 flex flex-col items-center justify-center gap-3 text-slate-400">
            <Loader2 className="w-8 h-8 animate-spin text-indigo-400" />
            <span className="text-sm font-medium">Loading schedule matrix...</span>
          </div>
        ) : filteredBatches.length > 0 ? (
          <table className="w-full border-collapse min-w-[1200px]">
            <thead>
              <tr>
                <th className="sticky left-0 z-20 w-48 p-3 bg-slate-950 border-r border-b border-slate-800 text-xs font-bold text-slate-300 uppercase tracking-wider text-left">
                  Batch Code
                </th>
                {[1, 2, 3, 4, 5, 6, 7, 8].map((periodNum) => (
                  <th
                    key={periodNum}
                    className="p-3 bg-slate-950 border-b border-r border-slate-800 text-xs font-bold text-slate-300 uppercase tracking-wider text-center"
                  >
                    Period {periodNum}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filteredBatches.map((batch) => {
                const bgName = getBatchGroupName(batch.batchGroup);
                const batchTimetable = activeTimetablesMap.get(batch.id);
                const batchLunchAfter = batchTimetable?.lunchAfterPeriod || 4;
                const batchTimes = calculateAllPeriodTimes(
                  daySettings || DEFAULT_DAY_SETTINGS,
                  batchLunchAfter,
                );
                const batchPeriods = lectureMatrix[batch.id] || {};

                return (
                  <tr key={batch.id} className="hover:bg-slate-850/30 transition">
                    {/* Sticky Batch Header */}
                    <td className="sticky left-0 z-10 p-3 bg-slate-950 border-r border-slate-800">
                      <div className="font-mono font-bold text-sm text-white">
                        {batch.code}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        {bgName && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded bg-indigo-500/10 text-indigo-300 border border-indigo-500/20">
                            {bgName}
                          </span>
                        )}
                        <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20">
                          Lunch: P{batchLunchAfter}
                        </span>
                        <span className="text-[10px] text-slate-500">
                          Yr {batch.year}
                        </span>
                      </div>
                    </td>

                    {/* Periods 1 to 8 */}
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((periodNum) => {
                      const lectures = batchPeriods[periodNum] || [];
                      const isLunchBreak = periodNum === batchLunchAfter;
                      const hasShortBreak = (daySettings?.shortBreaks || []).some(
                        (b: any) => b.afterPeriod === periodNum,
                      );
                      const periodInfo = batchTimes.find((p) => p.periodNumber === periodNum);

                      return (
                        <td
                          key={periodNum}
                          className={`p-1.5 border-r border-slate-800/60 min-w-[140px] h-20 align-top relative group ${
                            isLunchBreak
                              ? 'border-r-4 border-r-amber-500/80 bg-amber-500/5'
                              : hasShortBreak
                              ? 'border-r-2 border-r-indigo-500/60 bg-indigo-500/5'
                              : ''
                          }`}
                        >
                          <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1 px-1">
                            <span>P{periodNum}</span>
                            {periodInfo && (
                              <span className="font-mono text-slate-400 text-[9px]">
                                {periodInfo.startTime}-{periodInfo.endTime}
                              </span>
                            )}
                          </div>
                          {lectures.length === 0 ? (
                            <button
                              onClick={() => handleCellClick(batch, periodNum)}
                              className="w-full h-full rounded-lg border border-transparent hover:border-slate-700/60 flex items-center justify-center text-slate-600 opacity-0 group-hover:opacity-100 transition cursor-pointer text-xs"
                              title="Add Extra Lecture"
                            >
                              +
                            </button>
                          ) : (
                            <div className="space-y-1 h-full">
                              {lectures.map((lec) => {
                                const isCancelled =
                                  lec.status === LectureStatus.CANCELLED;
                                const isOverridden =
                                  lec.source === LectureSource.OVERRIDE ||
                                  lec.source === LectureSource.EXTRA;
                                const palette = getSubjectColor(lec.subjectCode);

                                return (
                                  <div
                                    key={lec.id}
                                    onClick={() => handleCellClick(batch, periodNum, lec)}
                                    className={`p-2 rounded-xl text-xs cursor-pointer transition shadow-sm border ${
                                      isCancelled
                                        ? 'bg-[repeating-linear-gradient(45deg,#1e1b4b_0,#1e1b4b_10px,#0f172a_10px,#0f172a_20px)] border-rose-500/30 text-rose-300 opacity-70'
                                        : `${palette.bg} ${palette.border} hover:scale-[1.01]`
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-1 mb-1">
                                      <span
                                        className={`font-mono font-bold text-[10px] ${
                                          isCancelled
                                            ? 'line-through text-slate-400'
                                            : palette.text
                                        }`}
                                      >
                                        {lec.subjectCode}
                                      </span>

                                      {isCancelled && (
                                        <span className="px-1 py-0.2 rounded text-[9px] font-bold bg-rose-500/20 text-rose-400 border border-rose-500/30">
                                          CANCELLED
                                        </span>
                                      )}

                                      {!isCancelled && isOverridden && (
                                        <span className="px-1 py-0.2 rounded text-[9px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                          MODIFIED
                                        </span>
                                      )}
                                    </div>

                                    {/* Section, Room, and Block badges */}
                                    <div className="flex flex-wrap items-center gap-1 mb-1 text-[9px]">
                                      {lec.sectionCode && (
                                        <span className="px-1 py-0.2 rounded font-mono font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                                          {lec.sectionPartition ? `${lec.sectionPartition}:${lec.sectionCode}` : lec.sectionCode}
                                        </span>
                                      )}
                                      {lec.roomLabel && (
                                        <span className="px-1 py-0.2 rounded font-mono bg-slate-800 text-slate-300 border border-slate-700">
                                          {lec.roomLabel}
                                        </span>
                                      )}
                                      {lec.blockSize && lec.blockSize > 1 && (
                                        <span className="px-1 py-0.2 rounded font-mono bg-purple-500/20 text-purple-300 border border-purple-500/30">
                                          {(lec.blockIndex ?? 0) + 1}/{lec.blockSize}
                                        </span>
                                      )}
                                    </div>

                                    <div className="truncate text-[10px] text-slate-400 flex items-center gap-1">
                                      <User className="w-2.5 h-2.5 shrink-0" />
                                      <span className="truncate">{lec.teacherName}</span>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <div className="py-20 text-center text-slate-500">
            <p className="text-sm">No batches match the selected filters.</p>
          </div>
        )}
      </div>

      {/* Override Modal */}
      <OverrideModal
        isOpen={overrideModal.isOpen}
        onClose={() => setOverrideModal({ isOpen: false })}
        onSuccess={() => refetchLectures()}
        lecture={overrideModal.lecture}
        batchId={overrideModal.batchId}
        batchCode={overrideModal.batchCode}
        date={selectedDate}
        periodNumber={overrideModal.periodNumber}
        availableLecturesOnDay={
          overrideModal.batchId
            ? Object.values(lectureMatrix[overrideModal.batchId] || {}).flat()
            : []
        }
      />

      {/* Generate Lectures Range Modal */}
      {genRangeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <h2 className="text-base font-bold text-white flex items-center gap-2 text-indigo-400">
              <Sparkles className="w-5 h-5" />
              <span>Generate Lectures Range</span>
            </h2>

            <p className="text-xs text-slate-400">
              Generate calendar lectures for all batches with active weekly timetables
              across the chosen date interval.
            </p>

            {genErrorMsg && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-400 text-xs">
                {genErrorMsg}
              </div>
            )}
            {genSuccessMsg && (
              <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-emerald-400 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{genSuccessMsg}</span>
              </div>
            )}

            <form onSubmit={handleGenerateRangeSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                    From Date
                  </label>
                  <input
                    type="date"
                    value={genFromDate}
                    onChange={(e) => setGenFromDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                    To Date
                  </label>
                  <input
                    type="date"
                    value={genToDate}
                    onChange={(e) => setGenToDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setGenRangeModalOpen(false);
                    setGenErrorMsg(null);
                    setGenSuccessMsg(null);
                  }}
                  className="px-4 py-2 text-xs text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={isGenerating}
                  className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl shadow-md transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isGenerating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Generate Lectures</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
