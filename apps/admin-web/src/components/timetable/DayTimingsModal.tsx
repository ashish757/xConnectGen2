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
  const [breakAfterPeriod, setBreakAfterPeriod] = useState(2);
  const [breakMinutes, setBreakMinutes] = useState(10);
  const [lunchMinutes, setLunchMinutes] = useState(50);
  const [lecturesPerDay, setLecturesPerDay] = useState(8);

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
      setBreakAfterPeriod(daySettings.breakAfterPeriod ?? 2);
      setBreakMinutes(daySettings.breakMinutes ?? 10);
      setLunchMinutes(daySettings.lunchMinutes || 50);
      setLecturesPerDay(daySettings.lecturesPerDay || 8);
    }
  }, [daySettings]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setConflicts([]);
    setSuccessMsg(null);

    try {
      await updateDaySettings({
        firstLectureStart,
        lectureMinutes: Number(lectureMinutes),
        breakAfterPeriod: Number(breakAfterPeriod),
        breakMinutes: Number(breakMinutes),
        lunchMinutes: Number(lunchMinutes),
        lecturesPerDay: Number(lecturesPerDay),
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
                Morning Break (mins)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={breakMinutes}
                  onChange={(e) => setBreakMinutes(Number(e.target.value))}
                  className="w-24 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
                />
                <span className="text-xs text-slate-400">after period</span>
                <input
                  type="number"
                  min={1}
                  max={6}
                  value={breakAfterPeriod}
                  onChange={(e) => setBreakAfterPeriod(Number(e.target.value))}
                  className="w-16 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
                />
              </div>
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

            <div>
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
                Lectures on or after this date will be rescheduled.
              </p>
            </div>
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
