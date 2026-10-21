import React, { useState, useEffect } from 'react';
import {
  Clock,
  Coffee,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Save,
  RotateCcw,
} from 'lucide-react';
import {
  useGetBellScheduleQuery,
  useReplaceBellScheduleMutation,
} from '../api/apiSlice';
import { BatchGroup, type BellPeriodItem } from '@xconnect/contracts';

const DEFAULT_GROUP1_PERIODS: BellPeriodItem[] = [
  { periodNumber: 1, startTime: '08:50', endTime: '09:40', lunchAfter: false },
  { periodNumber: 2, startTime: '09:40', endTime: '10:30', lunchAfter: false },
  { periodNumber: 3, startTime: '10:40', endTime: '11:30', lunchAfter: false },
  { periodNumber: 4, startTime: '11:30', endTime: '12:20', lunchAfter: true },
  { periodNumber: 5, startTime: '13:10', endTime: '14:00', lunchAfter: false },
  { periodNumber: 6, startTime: '14:00', endTime: '14:50', lunchAfter: false },
  { periodNumber: 7, startTime: '14:50', endTime: '15:40', lunchAfter: false },
  { periodNumber: 8, startTime: '15:40', endTime: '16:30', lunchAfter: false },
];

const DEFAULT_GROUP2_PERIODS: BellPeriodItem[] = [
  { periodNumber: 1, startTime: '08:50', endTime: '09:40', lunchAfter: false },
  { periodNumber: 2, startTime: '09:40', endTime: '10:30', lunchAfter: false },
  { periodNumber: 3, startTime: '10:40', endTime: '11:30', lunchAfter: false },
  { periodNumber: 4, startTime: '11:30', endTime: '12:20', lunchAfter: false },
  { periodNumber: 5, startTime: '12:20', endTime: '13:10', lunchAfter: true },
  { periodNumber: 6, startTime: '14:00', endTime: '14:50', lunchAfter: false },
  { periodNumber: 7, startTime: '14:50', endTime: '15:40', lunchAfter: false },
  { periodNumber: 8, startTime: '15:40', endTime: '16:30', lunchAfter: false },
];

export const BellSchedulesPage: React.FC = () => {
  const [selectedGroup, setSelectedGroup] = useState<BatchGroup>(BatchGroup.GROUP_1);
  const [periods, setPeriods] = useState<BellPeriodItem[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const { data, isLoading, refetch } = useGetBellScheduleQuery(selectedGroup);
  const [replaceSchedule, { isLoading: isSaving }] = useReplaceBellScheduleMutation();

  useEffect(() => {
    if (data?.periods && data.periods.length > 0) {
      setPeriods(data.periods);
    } else {
      // Fallback to default schedule if none configured yet
      setPeriods(
        selectedGroup === BatchGroup.GROUP_1
          ? DEFAULT_GROUP1_PERIODS
          : DEFAULT_GROUP2_PERIODS,
      );
    }
    setErrorMsg(null);
    setSuccessMsg(null);
  }, [data, selectedGroup]);

  const handlePeriodChange = (
    index: number,
    field: keyof BellPeriodItem,
    value: any,
  ) => {
    setPeriods((prev) => {
      const next = [...prev];
      if (field === 'lunchAfter' && value === true) {
        // Only one period can be marked as lunchAfter
        return next.map((p, idx) => ({
          ...p,
          lunchAfter: idx === index,
        }));
      }
      next[index] = { ...next[index], [field]: value };
      return next;
    });
  };

  const handleAddPeriod = () => {
    setPeriods((prev) => {
      const nextNum = prev.length + 1;
      const last = prev[prev.length - 1];
      const startTime = last ? last.endTime : '08:50';
      return [
        ...prev,
        {
          periodNumber: nextNum,
          startTime,
          endTime: startTime,
          lunchAfter: false,
        },
      ];
    });
  };

  const handleRemovePeriod = (index: number) => {
    setPeriods((prev) => {
      const filtered = prev.filter((_, idx) => idx !== index);
      // Re-number sequentially
      return filtered.map((p, idx) => ({
        ...p,
        periodNumber: idx + 1,
      }));
    });
  };

  const handleResetDefaults = () => {
    setPeriods(
      selectedGroup === BatchGroup.GROUP_1
        ? DEFAULT_GROUP1_PERIODS
        : DEFAULT_GROUP2_PERIODS,
    );
    setErrorMsg(null);
    setSuccessMsg('Reset to default timings.');
  };

  const handleSave = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);

    // Validate times
    for (let i = 0; i < periods.length; i++) {
      const p = periods[i];
      if (!p.startTime || !p.endTime) {
        setErrorMsg(`Period ${p.periodNumber} must have both start and end times.`);
        return;
      }
      if (p.startTime >= p.endTime) {
        setErrorMsg(
          `Period ${p.periodNumber}: Start time (${p.startTime}) must be strictly before end time (${p.endTime}).`,
        );
        return;
      }
      if (i > 0) {
        const prev = periods[i - 1];
        if (p.startTime < prev.endTime) {
          setErrorMsg(
            `Period ${p.periodNumber} overlaps with Period ${prev.periodNumber} (${p.startTime} < ${prev.endTime}).`,
          );
          return;
        }
      }
    }

    try {
      await replaceSchedule({
        batchGroup: selectedGroup,
        periods,
      }).unwrap();
      setSuccessMsg('Bell schedule saved and confirmed successfully!');
      refetch();
    } catch (err: any) {
      setErrorMsg(
        err?.data?.message || err?.message || 'Failed to save bell schedule.',
      );
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2.5">
            <Clock className="w-6 h-6 text-indigo-400" />
            <span>Bell Schedules</span>
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Configure period timelines and lunch break intervals for batch groups.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleResetDefaults}
            className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 font-medium transition flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Defaults</span>
          </button>
          <button
            onClick={handleSave}
            disabled={isSaving}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-xl shadow-lg shadow-indigo-600/20 transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {isSaving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            <span>Save Schedule</span>
          </button>
        </div>
      </div>

      {/* Group Switcher Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-800/80 pb-3">
        <button
          onClick={() => setSelectedGroup(BatchGroup.GROUP_1)}
          className={`px-5 py-2.5 rounded-xl font-semibold text-xs transition cursor-pointer flex items-center gap-2 ${
            selectedGroup === BatchGroup.GROUP_1
              ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20'
              : 'bg-slate-900/60 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          <span>Group 1 Schedule</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/20 text-indigo-100">
            Lunch after P4
          </span>
        </button>

        <button
          onClick={() => setSelectedGroup(BatchGroup.GROUP_2)}
          className={`px-5 py-2.5 rounded-xl font-semibold text-xs transition cursor-pointer flex items-center gap-2 ${
            selectedGroup === BatchGroup.GROUP_2
              ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20'
              : 'bg-slate-900/60 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          <span>Group 2 Schedule</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/20 text-indigo-100">
            Lunch after P5
          </span>
        </button>
      </div>

      {/* Notifications */}
      {errorMsg && (
        <div className="p-4 bg-rose-500/10 border border-rose-500/20 rounded-2xl text-rose-400 text-sm flex items-center gap-3">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {successMsg && (
        <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl text-emerald-400 text-sm flex items-center gap-3">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Periods Editor Card */}
      <div className="bg-slate-900/40 rounded-2xl border border-slate-800/80 overflow-hidden shadow-xl p-6 space-y-4">
        {isLoading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-400">
            <Loader2 className="w-7 h-7 animate-spin text-indigo-400" />
            <span className="text-sm">Loading schedule configuration...</span>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-12 gap-3 text-xs font-semibold text-slate-400 uppercase tracking-wider px-3 pb-2 border-b border-slate-800">
              <span className="col-span-2">Period</span>
              <span className="col-span-3">Start Time (24h)</span>
              <span className="col-span-3">End Time (24h)</span>
              <span className="col-span-3 text-center">Lunch Break</span>
              <span className="col-span-1 text-right">Delete</span>
            </div>

            {periods.map((period, index) => (
              <React.Fragment key={period.periodNumber}>
                <div
                  className={`grid grid-cols-12 gap-3 items-center p-3 rounded-xl border transition ${
                    period.lunchAfter
                      ? 'bg-amber-950/20 border-amber-500/30'
                      : 'bg-slate-950/60 border-slate-800/60'
                  }`}
                >
                  <div className="col-span-2 font-mono font-bold text-white text-sm flex items-center gap-2">
                    <span className="w-6 h-6 rounded-lg bg-slate-800 flex items-center justify-center text-xs text-indigo-300">
                      P{period.periodNumber}
                    </span>
                  </div>

                  <div className="col-span-3">
                    <input
                      type="time"
                      value={period.startTime}
                      onChange={(e) =>
                        handlePeriodChange(index, 'startTime', e.target.value)
                      }
                      className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="col-span-3">
                    <input
                      type="time"
                      value={period.endTime}
                      onChange={(e) =>
                        handlePeriodChange(index, 'endTime', e.target.value)
                      }
                      className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="col-span-3 flex justify-center">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={period.lunchAfter}
                        onChange={(e) =>
                          handlePeriodChange(index, 'lunchAfter', e.target.checked)
                        }
                        className="rounded border-slate-700 text-amber-500 focus:ring-0 bg-slate-900 cursor-pointer"
                      />
                      <span className="text-xs text-slate-300 font-medium">
                        Lunch After
                      </span>
                    </label>
                  </div>

                  <div className="col-span-1 text-right">
                    <button
                      onClick={() => handleRemovePeriod(index)}
                      disabled={periods.length <= 1}
                      className="p-1 hover:bg-slate-800 text-slate-500 hover:text-rose-400 rounded-lg transition cursor-pointer disabled:opacity-30"
                      title="Remove Period"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {period.lunchAfter && (
                  <div className="py-2.5 px-4 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-between text-xs text-amber-300">
                    <div className="flex items-center gap-2">
                      <Coffee className="w-4 h-4" />
                      <span className="font-semibold uppercase tracking-wider">
                        Lunch Break Interval
                      </span>
                    </div>
                    <span className="font-mono text-amber-200">
                      Starts after Period {period.periodNumber} ({period.endTime})
                    </span>
                  </div>
                )}
              </React.Fragment>
            ))}

            <button
              onClick={handleAddPeriod}
              className="w-full py-2.5 rounded-xl border border-dashed border-slate-700/80 hover:border-indigo-500/60 text-xs font-semibold text-slate-400 hover:text-indigo-300 transition flex items-center justify-center gap-2 bg-slate-950/40 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Period P{periods.length + 1}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
