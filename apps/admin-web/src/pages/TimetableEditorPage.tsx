import React, { useState, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  Printer,
  Download,
  Plus,
  Trash2,
  AlertTriangle,
  Loader2,
  Coffee,
  X,
  Sparkles,
  MapPin,
  User,
} from 'lucide-react';
import {
  useGetTimetableQuery,
  useGetSubjectsQuery,
  useGetTeachersQuery,
  useAddSlotMutation,
  useUpdateSlotMutation,
  useRemoveSlotMutation,
  useApplyTimetableFromMutation,
} from '../api/apiSlice';
import {
  SlotKind,
  SubGroup,
  TimetableStatus,
  type TimetableSlotResponse,
} from '@xconnect/contracts';
import {
  buildWeeklyGridMatrix,
  findIntraTimetableConflicts,
  getSubjectColor,
  DAYS_OF_WEEK,
  DAY_LABELS,
  getLunchBreakAfterPeriod,
} from '../utils/timetableLayout';

export const TimetableEditorPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { data: timetable, isLoading, refetch } = useGetTimetableQuery(id || '', {
    skip: !id,
  });
  const { data: subjectsData } = useGetSubjectsQuery({ active: true, pageSize: 200 });
  const { data: teachersData } = useGetTeachersQuery({ pageSize: 200 });

  const [addSlotMutation, { isLoading: isAdding }] = useAddSlotMutation();
  const [updateSlotMutation, { isLoading: isUpdating }] = useUpdateSlotMutation();
  const [removeSlotMutation, { isLoading: isRemoving }] = useRemoveSlotMutation();
  const [applyFromMutation, { isLoading: isActivating }] = useApplyTimetableFromMutation();

  // Slot Modal State
  const [slotModal, setSlotModal] = useState<{
    isOpen: boolean;
    slotId?: string;
    dayOfWeek: number;
    periodNumber: number;
    durationPeriods: number;
    kind: SlotKind;
    subGroup: SubGroup | 'ALL';
    subjectId: string;
    teacherId: string;
    room: string;
  }>({
    isOpen: false,
    dayOfWeek: 1,
    periodNumber: 1,
    durationPeriods: 1,
    kind: SlotKind.LECTURE,
    subGroup: 'ALL',
    subjectId: '',
    teacherId: '',
    room: '',
  });

  const [modalError, setModalError] = useState<string | null>(null);

  // Activation Modal State
  const [activationModalOpen, setActivationModalOpen] = useState(false);
  const [activationDate, setActivationDate] = useState(
    new Date().toISOString().split('T')[0],
  );
  const [activationError, setActivationError] = useState<string | null>(null);

  const gridMatrix = useMemo(() => {
    return buildWeeklyGridMatrix(
      timetable?.slots || [],
      timetable?.batchGroup,
      8,
    );
  }, [timetable?.slots, timetable?.batchGroup]);

  const conflicts = useMemo(() => {
    return findIntraTimetableConflicts(
      timetable?.slots || [],
      timetable?.batchGroup,
    );
  }, [timetable?.slots, timetable?.batchGroup]);

  const lunchAfter = getLunchBreakAfterPeriod(timetable?.batchGroup);

  const handleCellClick = (day: number, period: number, existingSlot?: TimetableSlotResponse) => {
    if (existingSlot) {
      setSlotModal({
        isOpen: true,
        slotId: existingSlot.id,
        dayOfWeek: existingSlot.dayOfWeek,
        periodNumber: existingSlot.periodNumber,
        durationPeriods: existingSlot.durationPeriods || 1,
        kind: existingSlot.kind,
        subGroup: existingSlot.subGroup || 'ALL',
        subjectId: existingSlot.subjectId,
        teacherId: existingSlot.teacherId,
        room: existingSlot.room || '',
      });
    } else {
      setSlotModal({
        isOpen: true,
        dayOfWeek: day,
        periodNumber: period,
        durationPeriods: 1,
        kind: SlotKind.LECTURE,
        subGroup: 'ALL',
        subjectId: subjectsData?.items?.[0]?.id || '',
        teacherId: teachersData?.items?.[0]?.id || '',
        room: '',
      });
    }
    setModalError(null);
  };

  const handleSaveSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!timetable) return;
    setModalError(null);

    const targetSubjectId = slotModal.subjectId || subjectsData?.items?.[0]?.id;
    const targetTeacherId = slotModal.teacherId || teachersData?.items?.[0]?.id;

    if (!targetSubjectId || !targetTeacherId) {
      setModalError('Subject and teacher selection are required.');
      return;
    }

    try {
      if (slotModal.slotId) {
        await updateSlotMutation({
          timetableId: timetable.id,
          slotId: slotModal.slotId,
          dayOfWeek: slotModal.dayOfWeek,
          periodNumber: slotModal.periodNumber,
          durationPeriods: Number(slotModal.durationPeriods),
          kind: slotModal.kind,
          subGroup: slotModal.subGroup === 'ALL' ? null : slotModal.subGroup,
          subjectId: targetSubjectId,
          teacherId: targetTeacherId,
          room: slotModal.room || null,
        }).unwrap();
      } else {
        await addSlotMutation({
          timetableId: timetable.id,
          dayOfWeek: slotModal.dayOfWeek,
          periodNumber: slotModal.periodNumber,
          durationPeriods: Number(slotModal.durationPeriods),
          kind: slotModal.kind,
          subGroup: slotModal.subGroup === 'ALL' ? null : slotModal.subGroup,
          subjectId: targetSubjectId,
          teacherId: targetTeacherId,
          room: slotModal.room || null,
        }).unwrap();
      }
      setSlotModal((prev) => ({ ...prev, isOpen: false }));
      refetch();
    } catch (err: any) {
      setModalError(err?.data?.message || err?.message || 'Failed to save slot.');
    }
  };

  const handleDeleteSlot = async () => {
    if (!timetable || !slotModal.slotId) return;
    if (!confirm('Are you sure you want to remove this slot?')) return;

    try {
      await removeSlotMutation({
        timetableId: timetable.id,
        slotId: slotModal.slotId,
      }).unwrap();
      setSlotModal((prev) => ({ ...prev, isOpen: false }));
      refetch();
    } catch (err: any) {
      setModalError(err?.data?.message || err?.message || 'Failed to remove slot.');
    }
  };

  const handleConfirmActivation = async () => {
    if (!timetable) return;
    setActivationError(null);
    try {
      await applyFromMutation({
        id: timetable.id,
        fromDate: activationDate,
      }).unwrap();
      setActivationModalOpen(false);
      refetch();
    } catch (err: any) {
      setActivationError(
        err?.data?.message || err?.message || 'Failed to activate timetable.',
      );
    }
  };

  const handleExportCsv = () => {
    if (!timetable) return;
    const headers = ['Day', 'Period', 'Kind', 'SubGroup', 'Subject Code', 'Subject Name', 'Teacher', 'Room'];
    const rows = (timetable.slots || []).map((s) => [
      DAY_LABELS[s.dayOfWeek],
      `P${s.periodNumber}`,
      s.kind,
      s.subGroup || 'ALL',
      s.subjectCode,
      `"${s.subjectName.replace(/"/g, '""')}"`,
      `"${s.teacherName.replace(/"/g, '""')}"`,
      s.room || '',
    ]);

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `timetable-${timetable.batchCode}-${timetable.effectiveFrom}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (isLoading) {
    return (
      <div className="py-24 flex flex-col items-center justify-center gap-3 text-slate-400">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-400" />
        <span className="text-sm font-medium">Loading weekly grid matrix...</span>
      </div>
    );
  }

  if (!timetable) {
    return (
      <div className="p-8 text-center text-slate-400 bg-slate-900 rounded-2xl border border-slate-800">
        <p>Timetable not found.</p>
        <button
          onClick={() => navigate('/timetables')}
          className="mt-4 px-4 py-2 bg-indigo-600 text-white rounded-xl text-xs font-semibold"
        >
          Back to Timetables
        </button>
      </div>
    );
  }

  const isDraft = timetable.status === TimetableStatus.DRAFT;
  const isActive = timetable.status === TimetableStatus.ACTIVE;

  return (
    <div className="space-y-6 max-w-[1500px]">
      {/* Top Header Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-slate-900/60 p-5 rounded-2xl border border-slate-800/80 shadow-xl">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/timetables')}
            className="p-2 hover:bg-slate-800 text-slate-400 hover:text-white rounded-xl transition cursor-pointer"
            title="Back to Timetables"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-200 border border-slate-700">
                {timetable.batchCode}
              </span>
              <span className="text-xs font-semibold px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-300 border border-indigo-500/20">
                {timetable.batchGroupName || timetable.batchGroup}
              </span>
              <span
                className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${
                  isActive
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                    : isDraft
                    ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                    : 'bg-slate-800 text-slate-400 border-slate-700'
                }`}
              >
                {timetable.status}
              </span>
              {timetable.needsReview && (
                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full border bg-amber-500/10 text-amber-300 border-amber-500/30 flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3 text-amber-400" />
                  <span>Review Needed</span>
                </span>
              )}
            </div>
            <h1 className="text-xl font-bold text-white mt-1">{timetable.name}</h1>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 print:hidden">
          <button
            onClick={handleExportCsv}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-300 rounded-xl transition flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>CSV</span>
          </button>
          <button
            onClick={() => window.print()}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-300 rounded-xl transition flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Print Grid</span>
          </button>
          {isDraft && (
            <button
              onClick={() => setActivationModalOpen(true)}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-xl shadow-lg shadow-emerald-600/20 transition flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>Activate Schedule</span>
            </button>
          )}
        </div>
      </div>

      {/* Conflicts Alert if any */}
      {conflicts.length > 0 && (
        <div className="p-4 bg-rose-500/10 border border-rose-500/20 rounded-2xl text-rose-300 text-xs space-y-1">
          <div className="flex items-center gap-2 font-bold text-rose-400">
            <AlertTriangle className="w-4 h-4" />
            <span>Schedule Conflicts Detected ({conflicts.length})</span>
          </div>
          <ul className="list-disc pl-5 space-y-0.5">
            {conflicts.map((c, idx) => (
              <li key={idx}>
                {DAY_LABELS[c.day]} Period {c.period}: {c.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Weekly Grid Editor */}
      <div className="bg-slate-900/40 rounded-2xl border border-slate-800/80 overflow-x-auto shadow-2xl p-4">
        <table className="w-full border-collapse min-w-[1000px]">
          <thead>
            <tr>
              <th className="w-24 p-3 bg-slate-950 border border-slate-800 text-xs font-bold text-slate-400 uppercase tracking-wider text-center">
                Period
              </th>
              {DAYS_OF_WEEK.map((day) => (
                <th
                  key={day}
                  className="p-3 bg-slate-950 border border-slate-800 text-xs font-bold text-slate-200 uppercase tracking-wider text-center"
                >
                  {DAY_LABELS[day]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((periodNum) => {
              const isLunchBreak = periodNum === lunchAfter;

              return (
                <React.Fragment key={periodNum}>
                  <tr>
                    <td className="p-3 bg-slate-950/80 border border-slate-800 text-center font-mono font-bold text-sm text-slate-300">
                      P{periodNum}
                    </td>

                    {DAYS_OF_WEEK.map((day) => {
                      const cell = gridMatrix[day]?.[periodNum];
                      const slots = cell?.slots || [];

                      return (
                        <td
                          key={day}
                          className="p-1.5 border border-slate-800/80 bg-slate-950/40 hover:bg-slate-900/60 transition min-w-[200px] h-24 align-top relative group"
                        >
                          {slots.length === 0 ? (
                            <button
                              onClick={() => handleCellClick(day, periodNum)}
                              className="w-full h-full min-h-[5.5rem] rounded-xl border border-dashed border-transparent hover:border-indigo-500/40 flex items-center justify-center text-slate-600 hover:text-indigo-400 opacity-0 group-hover:opacity-100 transition cursor-pointer"
                              title="Add slot"
                            >
                              <Plus className="w-5 h-5" />
                            </button>
                          ) : (
                            <div className="flex gap-1.5 h-full">
                              {slots.map(({ slot, isMultiPeriodContinuation }, sIdx) => {
                                const palette = getSubjectColor(slot.subjectCode);

                                return (
                                  <div
                                    key={sIdx}
                                    onClick={() => handleCellClick(day, periodNum, slot)}
                                    className={`flex-1 p-2 rounded-xl border text-xs cursor-pointer transition flex flex-col justify-between shadow-sm relative hover:scale-[1.01] ${
                                      palette.bg
                                    } ${palette.border} ${
                                      isMultiPeriodContinuation ? 'opacity-80' : ''
                                    }`}
                                  >
                                    <div>
                                      <div className="flex items-center justify-between gap-1 mb-1">
                                        <span className={`px-1.5 py-0.5 rounded font-mono font-bold text-[10px] ${palette.badge}`}>
                                          {slot.subjectCode}
                                        </span>
                                        {slot.subGroup && (
                                          <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                                            {slot.subGroup}
                                          </span>
                                        )}
                                      </div>

                                      <p className="font-semibold text-slate-100 line-clamp-1 text-[11px]">
                                        {slot.subjectName}
                                      </p>
                                    </div>

                                    <div className="mt-2 pt-1 border-t border-slate-800/40 text-[10px] text-slate-400 space-y-0.5">
                                      <div className="flex items-center gap-1 truncate">
                                        <User className="w-3 h-3 shrink-0 text-slate-500" />
                                        <span className="truncate">{slot.teacherName}</span>
                                      </div>
                                      {slot.room && (
                                        <div className="flex items-center gap-1 truncate text-slate-500">
                                          <MapPin className="w-3 h-3 shrink-0" />
                                          <span className="truncate">{slot.room}</span>
                                        </div>
                                      )}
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

                  {/* Lunch Break Bar */}
                  {isLunchBreak && (
                    <tr className="bg-amber-950/20 border-y-2 border-amber-500/30">
                      <td
                        colSpan={6}
                        className="py-2 px-4 text-center font-semibold text-xs text-amber-300 uppercase tracking-widest"
                      >
                        <div className="flex items-center justify-center gap-2">
                          <Coffee className="w-4 h-4" />
                          <span>Lunch Break (After Period {periodNum})</span>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Edit Slot Modal */}
      {slotModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Calendar className="w-5 h-5 text-indigo-400" />
                <span>
                  {slotModal.slotId ? 'Edit Timetable Slot' : 'Add Timetable Slot'}
                </span>
              </h2>
              <button
                onClick={() => setSlotModal((p) => ({ ...p, isOpen: false }))}
                className="p-1 text-slate-400 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {modalError && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-400 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleSaveSlot} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                    Day of Week
                  </label>
                  <select
                    value={slotModal.dayOfWeek}
                    onChange={(e) =>
                      setSlotModal((p) => ({
                        ...p,
                        dayOfWeek: Number(e.target.value),
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-indigo-500 cursor-pointer"
                  >
                    {DAYS_OF_WEEK.map((d) => (
                      <option key={d} value={d}>
                        {DAY_LABELS[d]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                    Start Period
                  </label>
                  <select
                    value={slotModal.periodNumber}
                    onChange={(e) =>
                      setSlotModal((p) => ({
                        ...p,
                        periodNumber: Number(e.target.value),
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-indigo-500 cursor-pointer"
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((p) => (
                      <option key={p} value={p}>
                        Period {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                    Kind
                  </label>
                  <select
                    value={slotModal.kind}
                    onChange={(e) =>
                      setSlotModal((p) => ({
                        ...p,
                        kind: e.target.value as SlotKind,
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-indigo-500 cursor-pointer"
                  >
                    <option value={SlotKind.LECTURE}>Lecture (Theory)</option>
                    <option value={SlotKind.LAB}>Lab Practical</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                    Sub-Group
                  </label>
                  <select
                    value={slotModal.subGroup}
                    onChange={(e) =>
                      setSlotModal((p) => ({
                        ...p,
                        subGroup: e.target.value as any,
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-indigo-500 cursor-pointer"
                  >
                    <option value="ALL">Entire Batch (ALL)</option>
                    <option value={SubGroup.G1}>Group 1 (G1)</option>
                    <option value={SubGroup.G2}>Group 2 (G2)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                    Duration
                  </label>
                  <select
                    value={slotModal.durationPeriods}
                    onChange={(e) =>
                      setSlotModal((p) => ({
                        ...p,
                        durationPeriods: Number(e.target.value),
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-indigo-500 cursor-pointer"
                  >
                    <option value={1}>1 Period (50 min)</option>
                    <option value={2}>2 Periods (100 min)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                  Subject / Course
                </label>
                <select
                  value={slotModal.subjectId}
                  onChange={(e) =>
                    setSlotModal((p) => ({ ...p, subjectId: e.target.value }))
                  }
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-indigo-500 cursor-pointer"
                >
                  {subjectsData?.items?.map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      {sub.code} - {sub.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                  Instructor / Teacher
                </label>
                <select
                  value={slotModal.teacherId}
                  onChange={(e) =>
                    setSlotModal((p) => ({ ...p, teacherId: e.target.value }))
                  }
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-indigo-500 cursor-pointer"
                >
                  {teachersData?.items?.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.email})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                  Classroom / Lab Room (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Room 302, Computer Lab 2"
                  value={slotModal.room}
                  onChange={(e) =>
                    setSlotModal((p) => ({ ...p, room: e.target.value }))
                  }
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-800">
                {slotModal.slotId ? (
                  <button
                    type="button"
                    disabled={isRemoving}
                    onClick={handleDeleteSlot}
                    className="px-3.5 py-2 bg-rose-600/10 hover:bg-rose-600/20 text-rose-400 border border-rose-500/20 text-xs font-semibold rounded-xl transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Delete Slot</span>
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setSlotModal((p) => ({ ...p, isOpen: false }))}
                    className="px-4 py-2 text-xs text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isAdding || isUpdating}
                    className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl shadow-md transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {(isAdding || isUpdating) && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    )}
                    <span>Save Slot</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Activation Modal */}
      {activationModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <h2 className="text-lg font-bold text-white flex items-center gap-2 text-emerald-400">
              <Sparkles className="w-5 h-5" />
              <span>Confirm Schedule Activation</span>
            </h2>

            <p className="text-xs text-slate-400">
              This will activate timetable{' '}
              <strong className="text-white">{timetable.name}</strong> for batch{' '}
              <strong className="text-white">{timetable.batchCode}</strong> and
              synchronize scheduled lectures starting from the chosen date.
            </p>

            {activationError && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-400 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{activationError}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                Effective From Date
              </label>
              <input
                type="date"
                value={activationDate}
                onChange={(e) => setActivationDate(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono text-white focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setActivationModalOpen(false)}
                className="px-4 py-2 text-xs text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isActivating}
                onClick={handleConfirmActivation}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-xl shadow-md transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isActivating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Activate Now</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
