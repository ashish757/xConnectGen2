import React, { useState, useMemo } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  AlertTriangle,
  Loader2,
  Sparkles,
  Info,
} from 'lucide-react';
import {
  useGetCalendarDaysQuery,
  useCreateCalendarDayMutation,
  useDeleteCalendarDayMutation,
  useGetLecturesQuery,
  useGetBatchesQuery,
  useGetBatchGroupsQuery,
} from '../api/apiSlice';
import {
  CalendarDayType,
  CalendarDayScopeKind,
  type CalendarDayResponse,
} from '@xconnect/contracts';
import { getBatchGroupName } from '../utils/timetableLayout';

export const CalendarPage: React.FC = () => {
  const [currentDate, setCurrentDate] = useState<Date>(() => new Date());
  const [selectedDayEvents, setSelectedDayEvents] = useState<{
    dateStr: string;
    events: CalendarDayResponse[];
  } | null>(null);

  // Declare Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalDate, setModalDate] = useState('');
  const [modalType, setModalType] = useState<CalendarDayType>(CalendarDayType.HOLIDAY);
  const [modalScope, setModalScope] = useState<CalendarDayScopeKind>(CalendarDayScopeKind.ALL);
  const [modalBatchGroup, setModalBatchGroup] = useState<string>('');
  const [modalBatchIds, setModalBatchIds] = useState<string[]>([]);
  const [shortenedPeriod, setShortenedPeriod] = useState<number>(4);
  const [reason, setReason] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);

  // Month boundary calculation
  const { fromDate, toDate, monthYearStr, daysInMonthGrid } = useMemo(() => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth(); // 0-indexed

    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);

    const fromDate = firstDay.toISOString().split('T')[0];
    const toDate = lastDay.toISOString().split('T')[0];

    const monthYearStr = firstDay.toLocaleString('default', {
      month: 'long',
      year: 'numeric',
    });

    // 42-cell grid (6 weeks)
    const grid: { date: Date; dateStr: string; isCurrentMonth: boolean }[] = [];
    const startDayOfWeek = firstDay.getDay(); // 0 = Sun

    // Previous month padding
    for (let i = startDayOfWeek - 1; i >= 0; i--) {
      const d = new Date(year, month, -i);
      grid.push({
        date: d,
        dateStr: d.toISOString().split('T')[0],
        isCurrentMonth: false,
      });
    }

    // Days in current month
    for (let day = 1; day <= lastDay.getDate(); day++) {
      const d = new Date(year, month, day);
      grid.push({
        date: d,
        dateStr: d.toISOString().split('T')[0],
        isCurrentMonth: true,
      });
    }

    // Next month padding
    const remaining = 42 - grid.length;
    for (let day = 1; day <= remaining; day++) {
      const d = new Date(year, month + 1, day);
      grid.push({
        date: d,
        dateStr: d.toISOString().split('T')[0],
        isCurrentMonth: false,
      });
    }

    return { fromDate, toDate, monthYearStr, daysInMonthGrid: grid };
  }, [currentDate]);

  const { data: calendarData, isLoading, refetch } = useGetCalendarDaysQuery({
    fromDate,
    toDate,
    pageSize: 100,
  });

  const { data: batchesData } = useGetBatchesQuery({ pageSize: 100 });

  // Preview lectures for the selected date in modal
  const { data: previewLecturesData, isFetching: isPreviewing } = useGetLecturesQuery(
    { date: modalDate, pageSize: 200 },
    { skip: !modalDate || !isModalOpen },
  );

  const [createCalendarDay, { isLoading: isCreating }] = useCreateCalendarDayMutation();
  const [deleteCalendarDay, { isLoading: isDeleting }] = useDeleteCalendarDayMutation();

  // Index events by date string
  const eventsByDate = useMemo(() => {
    const map: Record<string, CalendarDayResponse[]> = {};
    for (const ev of calendarData?.items || []) {
      if (!map[ev.date]) {
        map[ev.date] = [];
      }
      map[ev.date].push(ev);
    }
    return map;
  }, [calendarData?.items]);

  const handlePrevMonth = () => {
    setCurrentDate((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
  };

  const handleNextMonth = () => {
    setCurrentDate((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
  };

  const { data: batchGroupsData } = useGetBatchGroupsQuery();

  const handleOpenDeclare = (prefillDate?: string) => {
    const d = prefillDate || new Date().toISOString().split('T')[0];
    setModalDate(d);
    setModalType(CalendarDayType.HOLIDAY);
    setModalScope(CalendarDayScopeKind.ALL);
    setModalBatchGroup(batchGroupsData?.items?.[0]?.id || '');
    setModalBatchIds([]);
    setShortenedPeriod(4);
    setReason('');
    setModalError(null);
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    const trimmedReason = reason.trim();
    if (!trimmedReason) {
      setModalError('A specific reason is required to declare an academic calendar day.');
      return;
    }

    try {
      await createCalendarDay({
        date: modalDate,
        type: modalType,
        scopeKind: modalScope,
        batchGroup:
          modalScope === CalendarDayScopeKind.BATCH_GROUP
            ? modalBatchGroup
            : undefined,
        batchIds:
          modalScope === CalendarDayScopeKind.BATCHES
            ? modalBatchIds
            : undefined,
        shortenedAfterPeriod:
          modalType === CalendarDayType.SHORTENED
            ? Number(shortenedPeriod)
            : undefined,
        reason: trimmedReason,
      }).unwrap();

      setIsModalOpen(false);
      refetch();
    } catch (err: any) {
      setModalError(
        err?.data?.message || err?.message || 'Failed to declare calendar day.',
      );
    }
  };

  const handleDeleteEvent = async (id: string) => {
    if (!confirm('Are you sure you want to remove this calendar day exception?')) return;
    try {
      await deleteCalendarDay(id).unwrap();
      refetch();
      if (selectedDayEvents) {
        setSelectedDayEvents((prev) =>
          prev ? { ...prev, events: prev.events.filter((e) => e.id !== id) } : null,
        );
      }
    } catch (err: any) {
      alert(err?.data?.message || 'Failed to remove calendar day.');
    }
  };

  const affectedCount = previewLecturesData?.items?.length || 0;

  return (
    <div className="space-y-6 max-w-7xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-900/60 p-5 rounded-2xl border border-slate-800/80 shadow-xl">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2.5">
            <CalendarIcon className="w-6 h-6 text-indigo-400" />
            <span>Academic Calendar & Exceptions</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Manage official holidays, non-instructional days, and shortened academic schedules.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
            <button
              onClick={handlePrevMonth}
              className="p-1.5 text-slate-400 hover:text-white rounded-lg transition cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-bold text-slate-200 px-3">
              {monthYearStr}
            </span>
            <button
              onClick={handleNextMonth}
              className="p-1.5 text-slate-400 hover:text-white rounded-lg transition cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            onClick={() => handleOpenDeclare()}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-xl shadow-lg shadow-indigo-600/20 transition flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Declare Calendar Day</span>
          </button>
        </div>
      </div>

      {/* Month Calendar Grid */}
      <div className="bg-slate-900/40 rounded-2xl border border-slate-800/80 overflow-hidden shadow-2xl">
        {isLoading ? (
          <div className="py-24 flex flex-col items-center justify-center gap-3 text-slate-400">
            <Loader2 className="w-8 h-8 animate-spin text-indigo-400" />
            <span className="text-sm font-medium">Loading calendar schedule...</span>
          </div>
        ) : (
          <div>
            {/* Weekday Headers */}
            <div className="grid grid-cols-7 border-b border-slate-800 bg-slate-950/80 text-center text-xs font-bold text-slate-400 uppercase py-3">
              <span>Sun</span>
              <span>Mon</span>
              <span>Tue</span>
              <span>Wed</span>
              <span>Thu</span>
              <span>Fri</span>
              <span>Sat</span>
            </div>

            {/* 42 Calendar Cells */}
            <div className="grid grid-cols-7 divide-x divide-y divide-slate-800/60 bg-slate-950/20">
              {daysInMonthGrid.map((dayItem, index) => {
                const dayEvents = eventsByDate[dayItem.dateStr] || [];
                const hasHoliday = dayEvents.some((e) => e.type === CalendarDayType.HOLIDAY);
                const hasNoClass = dayEvents.some((e) => e.type === CalendarDayType.NO_CLASSES);
                const hasShortened = dayEvents.some((e) => e.type === CalendarDayType.SHORTENED);

                return (
                  <div
                    key={index}
                    onClick={() => {
                      if (dayEvents.length > 0) {
                        setSelectedDayEvents({ dateStr: dayItem.dateStr, events: dayEvents });
                      } else {
                        handleOpenDeclare(dayItem.dateStr);
                      }
                    }}
                    className={`min-h-[110px] p-2 flex flex-col justify-between transition cursor-pointer relative group ${
                      !dayItem.isCurrentMonth
                        ? 'opacity-30 bg-slate-950/40'
                        : 'hover:bg-slate-900/60'
                    } ${
                      hasHoliday
                        ? 'bg-rose-950/20'
                        : hasNoClass
                        ? 'bg-amber-950/20'
                        : hasShortened
                        ? 'bg-cyan-950/20'
                        : ''
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-xs font-bold font-mono ${
                          dayItem.isCurrentMonth ? 'text-slate-200' : 'text-slate-500'
                        }`}
                      >
                        {dayItem.date.getDate()}
                      </span>

                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenDeclare(dayItem.dateStr);
                        }}
                        className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-500 hover:text-white transition"
                        title="Add exception on this day"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Events Badges */}
                    <div className="space-y-1 mt-1">
                      {dayEvents.map((ev) => (
                        <div
                          key={ev.id}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold truncate border ${
                            ev.type === CalendarDayType.HOLIDAY
                              ? 'bg-rose-500/20 text-rose-300 border-rose-500/30'
                              : ev.type === CalendarDayType.NO_CLASSES
                              ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                              : 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30'
                          }`}
                        >
                          <span className="font-bold mr-1">{ev.type}:</span>
                          <span>{ev.reason || 'Exception'}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Selected Day Events Inspector Drawer/Modal */}
      {selectedDayEvents && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <CalendarIcon className="w-5 h-5 text-indigo-400" />
                <span>Exceptions for {selectedDayEvents.dateStr}</span>
              </h2>
              <button
                onClick={() => setSelectedDayEvents(null)}
                className="text-slate-400 hover:text-white text-xs font-medium cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="space-y-3">
              {selectedDayEvents.events.map((ev) => (
                <div
                  key={ev.id}
                  className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                        {ev.type}
                      </span>
                      <span className="text-xs font-mono text-slate-400">
                        Scope: {ev.scopeKind}
                      </span>
                    </div>
                    <p className="text-xs text-slate-200 mt-1">{ev.reason}</p>
                    {ev.shortenedAfterPeriod && (
                      <p className="text-[11px] text-amber-400 font-mono mt-0.5">
                        Shortened after Period {ev.shortenedAfterPeriod}
                      </p>
                    )}
                  </div>

                  <button
                    disabled={isDeleting}
                    onClick={() => handleDeleteEvent(ev.id)}
                    className="p-1.5 text-slate-500 hover:text-rose-400 hover:bg-slate-900 rounded-lg transition cursor-pointer"
                    title="Remove Exception"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <button
              onClick={() => {
                const date = selectedDayEvents.dateStr;
                setSelectedDayEvents(null);
                handleOpenDeclare(date);
              }}
              className="w-full py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-semibold transition cursor-pointer"
            >
              + Declare Another Exception on this Day
            </button>
          </div>
        </div>
      )}

      {/* Declare Calendar Day Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-4">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-indigo-400" />
              <span>Declare Academic Calendar Exception</span>
            </h2>

            {modalError && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-400 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                    Calendar Date
                  </label>
                  <input
                    type="date"
                    value={modalDate}
                    onChange={(e) => setModalDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                    Day Type
                  </label>
                  <select
                    value={modalType}
                    onChange={(e) => setModalType(e.target.value as CalendarDayType)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-indigo-500 cursor-pointer"
                  >
                    <option value={CalendarDayType.HOLIDAY}>Holiday (All Off)</option>
                    <option value={CalendarDayType.NO_CLASSES}>No Classes (Faculty On)</option>
                    <option value={CalendarDayType.SHORTENED}>Shortened Academic Day</option>
                  </select>
                </div>
              </div>

              {modalType === CalendarDayType.SHORTENED && (
                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                    Shortened After Period Number
                  </label>
                  <select
                    value={shortenedPeriod}
                    onChange={(e) => setShortenedPeriod(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white cursor-pointer"
                  >
                    {[1, 2, 3, 4, 5, 6, 7].map((p) => (
                      <option key={p} value={p}>
                        Lectures after Period {p} will be cancelled
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                  Scope
                </label>
                <select
                  value={modalScope}
                  onChange={(e) => setModalScope(e.target.value as CalendarDayScopeKind)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white cursor-pointer"
                >
                  <option value={CalendarDayScopeKind.ALL}>College-wide (All Batches)</option>
                  <option value={CalendarDayScopeKind.BATCH_GROUP}>Specific Batch Group</option>
                  <option value={CalendarDayScopeKind.BATCHES}>Select Batches</option>
                </select>
              </div>

              {modalScope === CalendarDayScopeKind.BATCH_GROUP && (
                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                    Batch Group
                  </label>
                  <select
                    value={modalBatchGroup}
                    onChange={(e) => setModalBatchGroup(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white cursor-pointer"
                  >
                    <option value="">Select a Batch Group...</option>
                    {batchGroupsData?.items?.map((bg) => (
                      <option key={bg.id} value={bg.name}>
                        {bg.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {modalScope === CalendarDayScopeKind.BATCHES && (
                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                    Applicable Batches
                  </label>
                  <select
                    multiple
                    value={modalBatchIds}
                    onChange={(e) =>
                      setModalBatchIds(
                        Array.from(e.target.selectedOptions, (option) => option.value),
                      )
                    }
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white h-24"
                  >
                    {batchesData?.items?.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.code} ({getBatchGroupName(b.batchGroup) || 'No Group'})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Lecture Preview Info */}
              <div className="p-3 bg-indigo-500/10 border border-indigo-500/20 rounded-xl text-xs text-indigo-300 flex items-center gap-2">
                <Info className="w-4 h-4 shrink-0" />
                <span>
                  {isPreviewing
                    ? 'Counting affected lectures...'
                    : `Currently ${affectedCount} scheduled lectures on ${modalDate}. Applicable lectures will be automatically updated.`}
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                  Official Reason (Mandatory for Governance)
                </label>
                <input
                  type="text"
                  placeholder="e.g. National Holiday, Annual Sports Day, Campus Convocation"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-xs text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl shadow-md transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isCreating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Declare Exception</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
