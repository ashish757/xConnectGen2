import React, { useState, useEffect } from 'react';
import {
  Clock,
  X,
  AlertCircle,
  Check,
  Loader2,
} from 'lucide-react';
import {
  useGetDaySettingsQuery,
  useUpdateDaySettingsMutation,
} from '../../api/apiSlice';

interface DayTimingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const DayTimingsModal: React.FC<DayTimingsModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { data: daySettings, refetch } = useGetDaySettingsQuery();
  const [updateDaySettings, { isLoading: isUpdating }] =
    useUpdateDaySettingsMutation();

  const [firstLectureStart, setFirstLectureStart] = useState('08:50');
  const [lectureMinutes, setLectureMinutes] = useState(50);
  const [lunchMinutes, setLunchMinutes] = useState(50);
  const [lecturesPerDay, setLecturesPerDay] = useState(8);
  const [shortBreaks, setShortBreaks] = useState<
    Array<{ afterPeriod: number; durationMinutes: number; label?: string }>
  >([
    { afterPeriod: 2, durationMinutes: 10, label: 'Short Break' },
  ]);

  const tomorrowStr = new Date(Date.now() + 24 * 60 * 60 * 1000)
    .toISOString()
    .split('T')[0];
  const [applyFrom, setApplyFrom] = useState(tomorrowStr);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<any[]>([]);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (daySettings) {
      setFirstLectureStart(daySettings.firstLectureStart || '08:50');
      setLectureMinutes(daySettings.lectureMinutes || 50);
      setLunchMinutes(daySettings.lunchMinutes || 50);
      setLecturesPerDay(daySettings.lecturesPerDay || 8);
      if (daySettings.shortBreaks && Array.isArray(daySettings.shortBreaks) && daySettings.shortBreaks.length > 0) {
        setShortBreaks(daySettings.shortBreaks);
      } else if (daySettings.breakAfterPeriod && daySettings.breakMinutes) {
        setShortBreaks([
          {
            afterPeriod: daySettings.breakAfterPeriod,
            durationMinutes: daySettings.breakMinutes,
            label: 'Short Break',
          },
        ]);
      }
    }
  }, [daySettings]);

  if (!isOpen) return null;

  const handleAddBreak = () => {
    const nextPeriod = shortBreaks.length > 0
      ? Math.min(lecturesPerDay - 1, Math.max(...shortBreaks.map(b => b.afterPeriod)) + 2)
      : 2;
    setShortBreaks([
      ...shortBreaks,
      { afterPeriod: nextPeriod, durationMinutes: 10, label: 'Short Break' },
    ]);
  };

  const handleRemoveBreak = (index: number) => {
    setShortBreaks(shortBreaks.filter((_, i) => i !== index));
  };

  const handleBreakChange = (
    index: number,
    field: 'afterPeriod' | 'durationMinutes' | 'label',
    val: any,
  ) => {
    const updated = [...shortBreaks];
    updated[index] = { ...updated[index], [field]: val };
    setShortBreaks(updated);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setConflicts([]);
    setSuccessMsg(null);

    try {
      await updateDaySettings({
        firstLectureStart,
        lectureMinutes: Number(lectureMinutes),
        lunchMinutes: Number(lunchMinutes),
        lecturesPerDay: Number(lecturesPerDay),
        shortBreaks: shortBreaks.map((b) => ({
          afterPeriod: Number(b.afterPeriod),
          durationMinutes: Number(b.durationMinutes),
          label: b.label || undefined,
        })),
        applyFrom,
      }).unwrap();

      setSuccessMsg('College day timings updated successfully.');
      refetch();
      setTimeout(() => {
        onClose();
      }, 1200);
    } catch (err: any) {
      const data = err?.data;
      setErrorMsg(data?.message || err?.message || 'Failed to update day timings.');
      if (Array.isArray(data?.conflicts)) {
        setConflicts(data.conflicts);
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-xl overflow-hidden shadow-2xl">
        <div className="p-5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Clock className="w-5 h-5 text-indigo-400" />
            <h3 className="font-bold text-base text-white">College Day Timings</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <p className="text-xs text-slate-400">
            Define institutional bell timings. All lecture start and end times across college timetables are automatically derived from these values plus each timetable&apos;s lunch period.
          </p>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">{errorMsg}</p>
                {conflicts.length > 0 && (
                  <div className="mt-2 space-y-1">
                    <p className="font-medium text-rose-200">Teacher conflicts detected:</p>
                    <ul className="list-disc list-inside space-y-0.5 text-[11px] text-rose-300/90">
                      {conflicts.map((c, i) => (
                        <li key={i}>
                          {c.teacherName || 'Teacher'}: {c.message || JSON.stringify(c)}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
              <Check className="w-4 h-4 text-emerald-400" />
              <span>{successMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                First Lecture Start
              </label>
              <input
                type="time"
                value={firstLectureStart}
                onChange={(e) => setFirstLectureStart(e.target.value)}
                required
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Lecture Duration (mins)
              </label>
              <input
                type="number"
                min={20}
                max={120}
                value={lectureMinutes}
                onChange={(e) => setLectureMinutes(Number(e.target.value))}
                required
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Lunch Break Duration (mins)
              </label>
              <input
                type="number"
                min={10}
                max={120}
                value={lunchMinutes}
                onChange={(e) => setLunchMinutes(Number(e.target.value))}
                required
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Lectures per Day
              </label>
              <input
                type="number"
                min={1}
                max={12}
                value={lecturesPerDay}
                onChange={(e) => setLecturesPerDay(Number(e.target.value))}
                required
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          {/* Short Breaks List Editor */}
          <div className="pt-2 border-t border-slate-800/80">
            <div className="flex items-center justify-between mb-2">
              <div>
                <label className="block text-xs font-semibold text-slate-200">
                  Short Breaks
                </label>
                <p className="text-[11px] text-slate-400">
                  Fixed breaks between lectures (e.g. 10m break after Period 2).
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddBreak}
                className="px-2.5 py-1 text-xs font-medium rounded-lg bg-indigo-600/30 text-indigo-300 hover:bg-indigo-600/50 border border-indigo-500/30 transition flex items-center gap-1 cursor-pointer"
              >
                + Add Break
              </button>
            </div>

            {shortBreaks.length === 0 ? (
              <p className="text-xs text-slate-500 italic py-2">
                No short breaks configured. Only lunch break will apply.
              </p>
            ) : (
              <div className="space-y-2">
                {shortBreaks.map((b, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                  >
                    <span className="text-slate-400 shrink-0">After Period</span>
                    <input
                      type="number"
                      min={1}
                      max={lecturesPerDay - 1}
                      value={b.afterPeriod}
                      onChange={(e) =>
                        handleBreakChange(idx, 'afterPeriod', Number(e.target.value))
                      }
                      className="w-14 bg-slate-900 border border-slate-700/80 rounded-lg px-2 py-1 text-slate-200 text-center font-mono focus:outline-none focus:border-indigo-500"
                    />

                    <span className="text-slate-400 shrink-0">Duration:</span>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={b.durationMinutes}
                      onChange={(e) =>
                        handleBreakChange(idx, 'durationMinutes', Number(e.target.value))
                      }
                      className="w-16 bg-slate-900 border border-slate-700/80 rounded-lg px-2 py-1 text-slate-200 text-center font-mono focus:outline-none focus:border-indigo-500"
                    />
                    <span className="text-slate-400 shrink-0">mins</span>

                    <input
                      type="text"
                      placeholder="Label (optional)"
                      value={b.label || ''}
                      onChange={(e) =>
                        handleBreakChange(idx, 'label', e.target.value)
                      }
                      className="flex-1 bg-slate-900 border border-slate-700/80 rounded-lg px-2 py-1 text-slate-200 focus:outline-none focus:border-indigo-500"
                    />

                    <button
                      type="button"
                      onClick={() => handleRemoveBreak(idx)}
                      className="p-1 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-950/30 transition cursor-pointer"
                      title="Remove break"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Calculated Schedule Preview */}
          <div className="pt-2 border-t border-slate-800/80">
            <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center justify-between">
              <span>Calculated Period Timings (Preview)</span>
              <span className="text-[11px] font-normal text-slate-500">Includes short breaks</span>
            </label>
            <div className="max-h-40 overflow-y-auto rounded-xl bg-slate-950 border border-slate-800 p-2 space-y-1">
              {(() => {
                const [startHour, startMin] = (firstLectureStart || '08:50').split(':').map(Number);
                if (isNaN(startHour) || isNaN(startMin)) return null;

                let currentMinutes = startHour * 60 + startMin;
                const schedule: Array<{
                  period: number;
                  start: string;
                  end: string;
                  breakAfter?: { duration: number; label: string };
                }> = [];

                const fmt = (mins: number) => {
                  const h = Math.floor(mins / 60) % 24;
                  const m = mins % 60;
                  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
                };

                const breaksMap = new Map<number, { duration: number; label: string }>();
                for (const b of shortBreaks) {
                  breaksMap.set(Number(b.afterPeriod), {
                    duration: Number(b.durationMinutes),
                    label: b.label || 'Short Break',
                  });
                }

                for (let p = 1; p <= lecturesPerDay; p++) {
                  const pStart = currentMinutes;
                  const pEnd = currentMinutes + Number(lectureMinutes);
                  currentMinutes = pEnd;

                  const breakInfo = breaksMap.get(p);
                  schedule.push({
                    period: p,
                    start: fmt(pStart),
                    end: fmt(pEnd),
                    breakAfter: breakInfo,
                  });

                  if (breakInfo) {
                    currentMinutes += breakInfo.duration;
                  }
                }

                return schedule.map((s) => (
                  <React.Fragment key={s.period}>
                    <div className="flex items-center justify-between text-xs py-1 px-2 rounded-lg bg-slate-900/50">
                      <span className="font-bold text-slate-300">Period {s.period}</span>
                      <span className="font-mono text-slate-400">{s.start} – {s.end}</span>
                    </div>
                    {s.breakAfter && (
                      <div className="flex items-center justify-between text-[11px] py-0.5 px-3 rounded-lg bg-indigo-950/40 text-indigo-300 border border-indigo-500/20">
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3 text-indigo-400" />
                          <span>{s.breakAfter.label} ({s.breakAfter.duration} mins)</span>
                        </span>
                        <span className="font-mono text-indigo-400/80">after P{s.period}</span>
                      </div>
                    )}
                  </React.Fragment>
                ));
              })()}
            </div>
          </div>

          <div className="pt-2 border-t border-slate-800/80">
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Apply From Date
            </label>
            <input
              type="date"
              min={tomorrowStr}
              value={applyFrom}
              onChange={(e) => setApplyFrom(e.target.value)}
              required
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Lectures on or after this date will be rescheduled with the new timings.
            </p>
          </div>

          <div className="pt-4 border-t border-slate-800 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-400 hover:text-white hover:bg-slate-800 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isUpdating}
              className="px-4 py-2 rounded-xl text-sm font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition flex items-center gap-2 disabled:opacity-50"
            >
              {isUpdating && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Save Day Timings</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
