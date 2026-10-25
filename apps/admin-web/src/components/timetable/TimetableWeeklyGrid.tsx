import React, { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Clock,
  Plus,
  Trash2,
  AlertTriangle,
  Loader2,
  X,
  Sparkles,
  Utensils,
  BookOpen,
  ArrowRight,
  ExternalLink,
  Columns,
  Rows,
} from 'lucide-react';
import {
  useGetDaySettingsQuery,
  useGetGroupSubjectQuery,
  useGetSubjectsQuery,
  useAddSlotMutation,
  useUpdateSlotMutation,
  useRemoveSlotMutation,
  useUpdateTimetableMutation,
  useSetTimetableStatusMutation,
  useApplyTimetableFromMutation,
  useDeleteTimetableMutation,
  useAddGroupSubjectMutation,
  useGetBatchPartitionsQuery,
  useGetTeacherOptionsQuery,
} from '../../api/apiSlice';
import { TeacherSelect } from '../common/TeacherSelect';
import { DayTimingsModal } from './DayTimingsModal';
import {
  SlotKind,
  SubGroup,
  TimetableStatus,
  calculateAllPeriodTimes,
  DEFAULT_DAY_SETTINGS,
  type TimetableResponse,
  type TimetableSlotResponse,
} from '@xconnect/contracts';
import {
  buildWeeklyGridMatrix,
  findIntraTimetableConflicts,
  getSubjectColor,
  DAYS_OF_WEEK,
  ALL_DAYS_OF_WEEK,
  DAY_LABELS,
} from '../../utils/timetableLayout';

interface TimetableWeeklyGridProps {
  timetable: TimetableResponse;
  onRefresh?: () => void;
  branchHasSubgroups?: boolean;
}

export const TimetableWeeklyGrid: React.FC<TimetableWeeklyGridProps> = ({
  timetable,
  onRefresh,
  branchHasSubgroups,
}) => {
  const { data: daySettings, refetch: refetchDaySettings } = useGetDaySettingsQuery();
  const { data: allActiveSubjects } = useGetSubjectsQuery({ active: true, pageSize: 200 });
  const { data: batchPartitions } = useGetBatchPartitionsQuery(timetable.batchId, {
    skip: !timetable.batchId,
  });
  const { data: teacherOptions = [] } = useGetTeacherOptionsQuery({ limit: 500 });

  const teacherShortCodes = useMemo(
    () => new Map(teacherOptions.map((t) => [t.id, t.shortCode])),
    [teacherOptions],
  );

  const subjectShortNames = useMemo(
    () => new Map((allActiveSubjects?.items || []).map((s) => [s.code, s.shortName])),
    [allActiveSubjects?.items],
  );

  // Memoized available groups for this batch (standard G1, G2 + any custom groups)
  const allAvailableGroups = useMemo(() => {
    const groupMap = new Map<string, { code: string; studentCount?: number; partition?: string }>();
    // Default standard groups always present
    groupMap.set('G1', { code: 'G1', partition: 'LAB' });
    groupMap.set('G2', { code: 'G2', partition: 'LAB' });

    if (batchPartitions?.partitions) {
      for (const p of batchPartitions.partitions) {
        for (const sec of p.sections) {
          groupMap.set(sec.code, {
            code: sec.code,
            studentCount: sec.studentCount,
            partition: p.partition,
          });
        }
      }
    }
    return Array.from(groupMap.values()).sort((a, b) => a.code.localeCompare(b.code));
  }, [batchPartitions?.partitions]);

  const [inlineGroupInput, setInlineGroupInput] = useState('');
  const [showAddInlineGroup, setShowAddInlineGroup] = useState(false);

  // If batch has a group, fetch that group's subjects
  const {
    data: groupSubjectsView,
    refetch: refetchGroupSubjects,
  } = useGetGroupSubjectQuery(timetable.batchGroupId || '', {
    skip: !timetable.batchGroupId,
  });

  const [addSlotMutation, { isLoading: isAdding }] = useAddSlotMutation();
  const [updateSlotMutation, { isLoading: isUpdating }] = useUpdateSlotMutation();
  const [removeSlotMutation, { isLoading: isRemoving }] = useRemoveSlotMutation();
  const [updateTimetableMutation, { isLoading: isUpdatingTimetable }] = useUpdateTimetableMutation();
  const [setTimetableStatusMutation, { isLoading: isSettingStatus }] = useSetTimetableStatusMutation();
  const [applyFromMutation, { isLoading: isApplyingFrom }] = useApplyTimetableFromMutation();
  const [deleteTimetableMutation, { isLoading: isDeletingTimetable }] = useDeleteTimetableMutation();
  const [addGroupSubjectMutation, { isLoading: isAddingSubjectToGroup }] = useAddGroupSubjectMutation();

  const isActivating = isSettingStatus || isApplyingFrom;

  // Delete timetable modal state
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Modals state
  const [isDayTimingsOpen, setIsDayTimingsOpen] = useState(false);

  // Lunch position change modal
  const tomorrowStr = new Date(Date.now() + 24 * 60 * 60 * 1000)
    .toISOString()
    .split('T')[0];
  const [pendingLunchPeriod, setPendingLunchPeriod] = useState<number | null>(null);
  const [lunchApplyFrom, setLunchApplyFrom] = useState(tomorrowStr);
  const [lunchChangeError, setLunchChangeError] = useState<string | null>(null);
  const [lunchConflicts, setLunchConflicts] = useState<any[]>([]);

  // Activation modal
  const [activationModalOpen, setActivationModalOpen] = useState(false);
  const [activationDate, setActivationDate] = useState(
    (timetable.effectiveFrom || tomorrowStr).slice(0, 10),
  );
  const [activationError, setActivationError] = useState<string | null>(null);

  // Slot modal state
  const [slotModal, setSlotModal] = useState<{
    isOpen: boolean;
    slotId?: string;
    dayOfWeek: number;
    periodNumber: number;
    durationPeriods: number;
    kind: SlotKind;
    targetType: 'ALL' | 'GROUPS';
    selectedGroups: string[];
    sectionPartition: string;
    sectionCode: string;
    subjectId: string;
    teacherId: string;
    room: string;
  }>({
    isOpen: false,
    dayOfWeek: 1,
    periodNumber: 1,
    durationPeriods: 1,
    kind: SlotKind.LECTURE,
    targetType: 'ALL',
    selectedGroups: [],
    sectionPartition: '',
    sectionCode: '',
    subjectId: '',
    teacherId: '',
    room: '',
  });

  const [modalError, setModalError] = useState<string | null>(null);
  const [modalConflictList, setModalConflictList] = useState<any[]>([]);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);

  // Layout view orientation & Saturday option (default off)
  const [layoutOrientation, setLayoutOrientation] = useState<'days-cols' | 'days-rows'>('days-cols');
  const [includeSaturday, setIncludeSaturday] = useState<boolean>(() => {
    return timetable.slots?.some((s) => s.dayOfWeek === 6) ?? false;
  });
  const activeDays = useMemo(
    () => (includeSaturday ? ALL_DAYS_OF_WEEK : DAYS_OF_WEEK),
    [includeSaturday],
  );

  // Quick "Add to this group's subjects" inline dialog state
  const [isAddGroupSubjectOpen, setIsAddGroupSubjectOpen] = useState(false);
  const [newGroupSubjectId, setNewGroupSubjectId] = useState('');
  const [addGroupSubjectError, setAddGroupSubjectError] = useState<string | null>(null);

  // Pure time calculations
  const settings = daySettings || DEFAULT_DAY_SETTINGS;
  const currentLunchAfter = timetable.lunchAfterPeriod || 4;
  const calculatedPeriods = useMemo(() => {
    return calculateAllPeriodTimes(settings, currentLunchAfter);
  }, [settings, currentLunchAfter]);

  // Derive lunch time range
  const lunchTimeRange = useMemo(() => {
    const periodBefore = calculatedPeriods.find((p) => p.periodNumber === currentLunchAfter);
    const periodAfter = calculatedPeriods.find((p) => p.periodNumber === currentLunchAfter + 1);
    if (periodBefore && periodAfter) {
      return `${periodBefore.endTime} - ${periodAfter.startTime}`;
    }
    return '';
  }, [calculatedPeriods, currentLunchAfter]);

interface AvailableSubjectOption {
  id: string;
  code: string;
  name: string;
  shortName: string | null;
  departmentId?: string;
  active?: boolean;
}

  // Group subject options available for this timetable's batch
  const availableSubjects = useMemo<AvailableSubjectOption[]>(() => {
    if (timetable.batchGroupId) {
      // Restricted to group subjects
      const groupList = Array.isArray(groupSubjectsView)
        ? groupSubjectsView
        : (groupSubjectsView as any)?.subjects || [];
      return groupList.map((s: any) => ({
        id: s.subjectId,
        code: s.subjectCode,
        name: s.subjectName,
        shortName:
          (allActiveSubjects?.items || []).find((sub) => sub.id === s.subjectId)?.shortName ||
          null,
        departmentId: s.departmentId,
        active: s.active,
      }));
    }
    // Unsegregated: all active catalog subjects
    return (allActiveSubjects?.items || []).map((s) => ({
      id: s.id,
      code: s.code,
      name: s.name,
      shortName: s.shortName || null,
      departmentId: s.departmentId,
      active: s.active,
    }));
  }, [timetable.batchGroupId, groupSubjectsView, allActiveSubjects?.items]);

  // Subject catalog options for adding to group
  const unassignedCatalogSubjects = useMemo(() => {
    if (!timetable.batchGroupId) return [];
    const groupList = Array.isArray(groupSubjectsView)
      ? groupSubjectsView
      : (groupSubjectsView as any)?.subjects || [];
    const assignedIds = new Set(groupList.map((s: any) => s.subjectId));
    return (allActiveSubjects?.items || []).filter((s) => !assignedIds.has(s.id));
  }, [timetable.batchGroupId, groupSubjectsView, allActiveSubjects?.items]);

  const selectedSubjectObj = useMemo(() => {
    return availableSubjects.find((s) => s.id === slotModal.subjectId);
  }, [availableSubjects, slotModal.subjectId]);

  const gridMatrix = useMemo(() => {
    return buildWeeklyGridMatrix(
      timetable.slots || [],
      timetable.batchGroup,
      settings.lecturesPerDay || 8,
      currentLunchAfter,
      settings.shortBreaks,
      activeDays,
    );
  }, [timetable.slots, timetable.batchGroup, settings.lecturesPerDay, currentLunchAfter, settings.shortBreaks, activeDays]);

  const conflicts = useMemo(() => {
    return findIntraTimetableConflicts(
      timetable.slots || [],
      timetable.batchGroup,
      currentLunchAfter,
      settings.shortBreaks,
    );
  }, [timetable.slots, timetable.batchGroup, currentLunchAfter, settings.shortBreaks]);

  const renderedGrid = useMemo(() => {
    const result: Record<number, Record<number, { rendered: boolean; span?: number }>> = {};
    for (const day of activeDays) {
      result[day] = {};
      let skipUntilPeriod = 0;
      for (const p of calculatedPeriods) {
        const pNum = p.periodNumber;
        if (pNum <= skipUntilPeriod) {
          result[day][pNum] = { rendered: false };
          continue;
        }
        const cell = gridMatrix[day]?.[pNum];
        const startingSlots = (cell?.slots || []).filter((s) => !s.isMultiPeriodContinuation);
        const maxDuration = Math.max(1, ...startingSlots.map((s) => s.slot.durationPeriods || 1));
        if (maxDuration > 1) {
          result[day][pNum] = { rendered: true, span: maxDuration };
          skipUntilPeriod = pNum + maxDuration - 1;
        } else {
          result[day][pNum] = { rendered: true, span: 1 };
        }
      }
    }
    return result;
  }, [calculatedPeriods, gridMatrix, activeDays]);

  // Handle lunch dropdown change
  const handleLunchDropdownChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = Number(e.target.value);
    if (val !== currentLunchAfter) {
      setPendingLunchPeriod(val);
      setLunchApplyFrom(tomorrowStr);
      setLunchChangeError(null);
      setLunchConflicts([]);
    }
  };

  const handleConfirmLunchChange = async () => {
    if (pendingLunchPeriod === null) return;
    setLunchChangeError(null);
    setLunchConflicts([]);

    try {
      await updateTimetableMutation({
        id: timetable.id,
        lunchAfterPeriod: pendingLunchPeriod,
        applyFrom: lunchApplyFrom,
        applyFromDate: lunchApplyFrom,
      }).unwrap();

      setPendingLunchPeriod(null);
      if (onRefresh) onRefresh();
    } catch (err: any) {
      const data = err?.data;
      setLunchChangeError(data?.message || err?.message || 'Failed to update lunch period.');
      if (Array.isArray(data?.conflicts)) {
        setLunchConflicts(data.conflicts);
      }
    }
  };

  const handleCellClick = (day: number, period: number, existingSlot?: TimetableSlotResponse) => {
    setModalError(null);
    setModalConflictList([]);
    setIsConfirmingDelete(false);
    setIsAddGroupSubjectOpen(false);
    setShowAddInlineGroup(false);
    setInlineGroupInput('');

    if (existingSlot) {
      const hasSec = Boolean(existingSlot.sectionCode);
      const hasSub = Boolean(existingSlot.subGroup);
      const isGroupTarget = hasSec || hasSub;
      const initialGroups = existingSlot.sectionCode
        ? existingSlot.sectionCode
            .split(',')
            .map((s) => s.trim().toUpperCase())
            .filter(Boolean)
        : existingSlot.subGroup
        ? [String(existingSlot.subGroup)]
        : [];

      setSlotModal({
        isOpen: true,
        slotId: existingSlot.id,
        dayOfWeek: existingSlot.dayOfWeek,
        periodNumber: existingSlot.periodNumber,
        durationPeriods: existingSlot.durationPeriods || 1,
        kind: existingSlot.kind,
        targetType: isGroupTarget ? 'GROUPS' : 'ALL',
        selectedGroups: initialGroups,
        sectionPartition: existingSlot.sectionPartition || (hasSub ? 'LAB' : 'LAB'),
        sectionCode: existingSlot.sectionCode || (hasSub ? String(existingSlot.subGroup) : ''),
        subjectId: existingSlot.subjectId,
        teacherId: existingSlot.teacherId,
        room: existingSlot.roomLabel || existingSlot.room || '',
      });
    } else {
      const defaultSubId = availableSubjects[0]?.id || '';
      setSlotModal({
        isOpen: true,
        dayOfWeek: day,
        periodNumber: period,
        durationPeriods: 1,
        kind: SlotKind.LECTURE,
        targetType: 'ALL',
        selectedGroups: [],
        sectionPartition: 'LAB',
        sectionCode: '',
        subjectId: defaultSubId,
        teacherId: '',
        room: '',
      });
    }
  };

  const handleSaveSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setModalConflictList([]);

    const targetSubjectId = slotModal.subjectId;
    const targetTeacherId = slotModal.teacherId;

    if (!targetSubjectId || !targetTeacherId) {
      setModalError('Subject and faculty member selection are required.');
      return;
    }

    let sectionPartition: string | null = null;
    let sectionCode: string | null = null;
    let subGroup: SubGroup | null = null;

    if (slotModal.targetType === 'GROUPS') {
      if (slotModal.selectedGroups.length === 0) {
        setModalError('Please select at least one group (e.g. G1, G2, or custom group) or choose Entire Batch.');
        return;
      }
      const uniqueSelected = Array.from(
        new Set(slotModal.selectedGroups.map((g) => g.trim().toUpperCase())),
      ).sort();

      sectionCode = uniqueSelected.join(',');
      sectionPartition = slotModal.sectionPartition || 'LAB';

      if (uniqueSelected.length === 1) {
        if (uniqueSelected[0] === 'G1') subGroup = SubGroup.G1;
        else if (uniqueSelected[0] === 'G2') subGroup = SubGroup.G2;
      }
    }

    const payload = {
      dayOfWeek: slotModal.dayOfWeek,
      periodNumber: slotModal.periodNumber,
      durationPeriods: Number(slotModal.durationPeriods),
      kind: slotModal.kind,
      subGroup,
      sectionPartition,
      sectionCode,
      subjectId: targetSubjectId,
      teacherId: targetTeacherId,
      room: slotModal.room ? slotModal.room.trim().slice(0, 20) : null,
      roomLabel: slotModal.room ? slotModal.room.trim().slice(0, 20) : null,
    };

    try {
      if (slotModal.slotId) {
        await updateSlotMutation({
          timetableId: timetable.id,
          slotId: slotModal.slotId,
          ...payload,
        }).unwrap();
      } else {
        await addSlotMutation({
          timetableId: timetable.id,
          ...payload,
        }).unwrap();
      }

      setSlotModal((prev) => ({ ...prev, isOpen: false }));
      if (onRefresh) onRefresh();
    } catch (err: any) {
      const data = err?.data;
      setModalError(data?.message || err?.message || 'Failed to save timetable slot.');
      if (Array.isArray(data?.conflicts)) {
        setModalConflictList(data.conflicts);
      }
    }
  };

  const handleDeleteSlot = async () => {
    if (!slotModal.slotId) return;
    setModalError(null);

    try {
      await removeSlotMutation({
        timetableId: timetable.id,
        slotId: slotModal.slotId,
      }).unwrap();
      setIsConfirmingDelete(false);
      setSlotModal((prev) => ({ ...prev, isOpen: false }));
      if (onRefresh) onRefresh();
    } catch (err: any) {
      setIsConfirmingDelete(false);
      setModalError(err?.data?.message || err?.message || 'Failed to delete slot.');
    }
  };

  const handleAddSubjectToGroup = async () => {
    if (!timetable.batchGroupId || !newGroupSubjectId) return;
    setAddGroupSubjectError(null);

    try {
      await addGroupSubjectMutation({
        batchGroupId: timetable.batchGroupId,
        subjectId: newGroupSubjectId,
      }).unwrap();

      // Refresh group subjects and auto-select in slot modal
      refetchGroupSubjects();
      setSlotModal((prev) => ({ ...prev, subjectId: newGroupSubjectId }));
      setIsAddGroupSubjectOpen(false);
      setNewGroupSubjectId('');
    } catch (err: any) {
      setAddGroupSubjectError(err?.data?.message || 'Failed to add subject to group.');
    }
  };

  const handleActivateTimetable = async () => {
    setActivationError(null);
    try {
      if (isDraft) {
        if (activationDate && activationDate !== timetable.effectiveFrom) {
          await updateTimetableMutation({
            id: timetable.id,
            name: timetable.name,
            effectiveFrom: activationDate,
          }).unwrap();
        }
        await setTimetableStatusMutation({
          id: timetable.id,
          status: TimetableStatus.ACTIVE,
        }).unwrap();
      } else {
        const cleanDate = (activationDate || timetable.effectiveFrom || tomorrowStr).slice(0, 10);
        await applyFromMutation({
          id: timetable.id,
          fromDate: cleanDate,
        }).unwrap();
      }
      setActivationModalOpen(false);
      if (onRefresh) onRefresh();
    } catch (err: any) {
      setActivationError(err?.data?.message || err?.message || 'Failed to activate timetable.');
    }
  };

  const isDraft = timetable.status === TimetableStatus.DRAFT;
  const isActive = timetable.status === TimetableStatus.ACTIVE;

  const handleDeleteTimetable = async () => {
    if (isActive) return;
    setDeleteError(null);
    try {
      await deleteTimetableMutation(timetable.id).unwrap();
      setIsDeleteModalOpen(false);
      if (onRefresh) onRefresh();
    } catch (err: any) {
      setDeleteError(err?.data?.message || err?.message || 'Failed to delete timetable.');
    }
  };

  // Options for lunch dropdown: 4 and 5 first, then 1, 2, 3, 6, 7
  const lunchDropdownOptions = [4, 5, 1, 2, 3, 6, 7].filter(
    (p) => p < (settings.lecturesPerDay || 8),
  );

  const renderSlotCellContent = (day: number, pNum: number) => {
    const cell = gridMatrix[day]?.[pNum];
    const startingSlots = (cell?.slots || []).filter((s) => !s.isMultiPeriodContinuation);
    const sortedSlots = [...startingSlots].sort((a, b) =>
      (a.slot.sectionCode || a.slot.subGroup || '').localeCompare(
        b.slot.sectionCode || b.slot.subGroup || '',
      ),
    );

    if (sortedSlots.length === 0) {
      return (
        <button
          type="button"
          onClick={() => handleCellClick(day, pNum)}
          className="w-full h-full min-h-[5.5rem] rounded-xl border border-dashed border-transparent hover:border-indigo-500/40 flex items-center justify-center text-slate-600 hover:text-indigo-400 opacity-0 group-hover:opacity-100 transition cursor-pointer"
          title="Add slot"
        >
          <Plus className="w-5 h-5" />
        </button>
      );
    }

    return (
      <div className="flex flex-col gap-1.5 h-full">
        {sortedSlots.map(({ slot }) => {
          const palette = getSubjectColor(slot.subjectCode);
          const teacherInitial = teacherShortCodes.get(slot.teacherId);
          const subjectShortName = subjectShortNames.get(slot.subjectCode);
          const slotConflicts = conflicts.filter(
            (c) => c.slotId1 === slot.id || c.slotId2 === slot.id,
          );
          const hasConflict = slotConflicts.length > 0;
          const duration = slot.durationPeriods || 1;
          const endPeriod = slot.periodNumber + duration - 1;
          const sectionLabel =
            slot.sectionCode
              ? slot.sectionCode.replace(/,/g, ' + ')
              : slot.subGroup
              ? `G${slot.subGroup}`
              : null;
          const roomText = slot.roomLabel || slot.room;

          return (
            <div
              key={slot.id}
              onClick={() => handleCellClick(day, pNum, slot)}
              title={`${slot.subjectCode} - ${slot.subjectName}\nFaculty: ${slot.teacherName}${teacherInitial ? ` (${teacherInitial})` : ''}\n${sectionLabel ? `Section: ${sectionLabel}\n` : ''}${roomText ? `Room: ${roomText}\n` : ''}${duration > 1 ? `Periods: P${slot.periodNumber}-P${endPeriod} (${duration} periods)` : `Period P${slot.periodNumber}`}${hasConflict ? `\n\nCONFLICTS:\n${slotConflicts.map((c) => c.message).join('\n')}` : ''}`}
              className={`p-2 rounded-xl border transition cursor-pointer flex flex-col justify-between ${
                hasConflict
                  ? 'bg-rose-950/50 border-rose-500/70 ring-1 ring-rose-500'
                  : `${palette.bg} ${palette.border} ${palette.pattern}`
              } hover:shadow-lg relative`}
            >
              <div className="flex items-start justify-between gap-1">
                <div className="flex items-center gap-1 flex-wrap">
                  <span className="font-bold text-xs text-white">
                    {slot.subjectCode}
                  </span>
                  {subjectShortName && (
                    <span className="text-[10px] font-semibold text-slate-300">
                      ({subjectShortName})
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  {hasConflict && (
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                  )}
                  {sectionLabel && (
                    <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30">
                      {sectionLabel}
                    </span>
                  )}
                </div>
              </div>

              <div className="text-xs text-slate-200 font-medium truncate mt-0.5">
                {slot.subjectName}
              </div>

              {duration > 1 && (
                <div className="mt-1">
                  <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                    P{slot.periodNumber}-P{endPeriod} ({duration} periods)
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between text-[11px] text-slate-400 mt-1">
                <span className="truncate flex items-center gap-1">
                  {teacherInitial ? (
                    <span className="font-mono font-bold text-amber-300 px-1 py-0.2 rounded bg-amber-500/10 border border-amber-500/20 text-[10px]">
                      {teacherInitial}
                    </span>
                  ) : null}
                  <span className="truncate">{slot.teacherName}</span>
                </span>
                {roomText && (
                  <span className="text-[10px] text-slate-300 font-mono bg-slate-900/80 px-1.5 py-0.2 rounded border border-slate-700 ml-1">
                    {roomText}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header Card */}
      <div className="bg-slate-900/80 p-5 rounded-2xl border border-slate-800/80 shadow-xl flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-lg bg-slate-800 text-slate-100 border border-slate-700">
              {timetable.batchCode}
            </span>

            {timetable.batchGroupId ? (
              <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-indigo-500/10 text-indigo-300 border border-indigo-500/25 flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5" />
                <span>{timetable.batchGroupName || 'Group Assigned'}</span>
              </span>
            ) : (
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-slate-800/80 text-slate-400 border border-slate-700/80">
                  Unsegregated (No Group)
                </span>
                {branchHasSubgroups && (
                  <Link
                    to="/batches"
                    className="text-xs font-medium text-indigo-400 hover:text-indigo-300 underline flex items-center gap-0.5"
                  >
                    <span>Assign subgroup</span>
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                )}
              </div>
            )}

            <span
              className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${
                isActive
                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                  : isDraft
                  ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                  : 'bg-slate-800 text-slate-400 border-slate-700'
              }`}
            >
              {timetable.status}
            </span>

            <span className="text-xs text-slate-400 ml-1">
              Effective: {timetable.effectiveFrom} {timetable.effectiveTo ? `to ${timetable.effectiveTo}` : ''}
            </span>
          </div>

          <h2 className="text-xl font-bold text-white tracking-tight">{timetable.name}</h2>
        </div>

        {/* Header Controls: Lunch dropdown, Day timings, Activation, Orientation, Saturday */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Orientation View Switcher */}
          <div className="flex items-center bg-slate-950/70 border border-slate-800 rounded-xl p-1 text-xs">
            <button
              type="button"
              onClick={() => setLayoutOrientation('days-cols')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-semibold transition cursor-pointer ${
                layoutOrientation === 'days-cols'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Days in Columns, Periods in Rows"
            >
              <Columns className="w-3.5 h-3.5" />
              <span>Days in Columns</span>
            </button>
            <button
              type="button"
              onClick={() => setLayoutOrientation('days-rows')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-semibold transition cursor-pointer ${
                layoutOrientation === 'days-rows'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Days in Rows, Periods in Columns"
            >
              <Rows className="w-3.5 h-3.5" />
              <span>Days in Rows</span>
            </button>
          </div>

          {/* Saturday Classes Toggle */}
          <label className="flex items-center gap-2 cursor-pointer bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-1.5 text-xs select-none hover:border-slate-700 transition">
            <input
              type="checkbox"
              checked={includeSaturday}
              onChange={(e) => setIncludeSaturday(e.target.checked)}
              className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-indigo-600 focus:ring-0 focus:ring-offset-0 cursor-pointer"
            />
            <span className="text-slate-300 font-medium">Saturday Classes</span>
          </label>

          {/* Lunch After Period Dropdown */}
          <div className="flex items-center gap-2 bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-1.5 text-xs">
            <Utensils className="w-3.5 h-3.5 text-amber-400" />
            <span className="text-slate-400 font-medium">Lunch after:</span>
            <select
              value={currentLunchAfter}
              onChange={handleLunchDropdownChange}
              className="bg-transparent text-slate-200 font-semibold focus:outline-none cursor-pointer"
            >
              {lunchDropdownOptions.map((opt) => (
                <option key={opt} value={opt} className="bg-slate-900 text-slate-200">
                  Period {opt} {opt === 4 ? '(Default)' : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Day Timings Button */}
          <button
            type="button"
            onClick={() => setIsDayTimingsOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-800/80 hover:bg-slate-800 text-slate-200 border border-slate-700/80 transition cursor-pointer"
          >
            <Clock className="w-3.5 h-3.5 text-indigo-400" />
            <span>Day Timings</span>
          </button>

          {/* Activate Schedule button */}
          {isDraft && (
            <button
              type="button"
              onClick={() => setActivationModalOpen(true)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-600/20 transition cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Activate Timetable</span>
            </button>
          )}

          {/* Delete Timetable button */}
          {isActive ? (
            <button
              type="button"
              disabled
              title="Active timetables cannot be deleted. Activate another timetable first."
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-900 text-slate-600 border border-slate-800 cursor-not-allowed opacity-60"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete (Active Protected)</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setDeleteError(null);
                setIsDeleteModalOpen(true);
              }}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-800/60 transition cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Timetable</span>
            </button>
          )}
        </div>
      </div>

      {/* Intra-timetable Conflicts Alert */}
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

      {/* Weekly Matrix Grid */}
      <div className="bg-slate-900/40 rounded-2xl border border-slate-800/80 overflow-x-auto shadow-2xl p-4">
        {layoutOrientation === 'days-cols' ? (
          <table className="w-full border-collapse min-w-[1050px]">
            <thead>
              <tr>
                <th className="w-32 p-3 bg-slate-950 border border-slate-800 text-xs font-bold text-slate-400 uppercase tracking-wider text-center">
                  Period
                </th>
                {activeDays.map((day) => (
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
              {calculatedPeriods.map((periodInfo) => {
                const pNum = periodInfo.periodNumber;
                const isLunchBreak = pNum === currentLunchAfter;
                const shortBreakAfterThisPeriod = (settings.shortBreaks || []).find((b) => b.afterPeriod === pNum);

                return (
                  <React.Fragment key={pNum}>
                    <tr>
                      {/* Period Header with calculated time */}
                      <td className="p-3 bg-slate-950/80 border border-slate-800 text-center font-mono">
                        <div className="font-bold text-sm text-slate-200">P{pNum}</div>
                        <div className="text-[11px] text-slate-400 font-sans mt-0.5">
                          {periodInfo.startTime} - {periodInfo.endTime}
                        </div>
                      </td>

                      {/* Monday - Saturday Cells */}
                      {activeDays.map((day) => {
                        const cellMeta = renderedGrid[day]?.[pNum];
                        if (!cellMeta || !cellMeta.rendered) {
                          return null; // Merged with previous period via rowSpan
                        }

                        const rowSpan = cellMeta.span && cellMeta.span > 1 ? cellMeta.span : undefined;

                        return (
                          <td
                            key={day}
                            rowSpan={rowSpan}
                            className={`p-1.5 border border-slate-800/80 bg-slate-950/40 hover:bg-slate-900/60 transition min-w-[190px] ${
                              rowSpan ? `h-${24 * rowSpan}` : 'h-24'
                            } align-top relative group`}
                          >
                            {renderSlotCellContent(day, pNum)}
                          </td>
                        );
                      })}
                    </tr>

                    {/* Short Break Divider Row */}
                    {shortBreakAfterThisPeriod && (
                      <tr className="bg-gradient-to-r from-indigo-500/10 via-indigo-500/20 to-indigo-500/10 border-y border-indigo-500/30">
                        <td colSpan={activeDays.length + 1} className="py-2 px-4 text-center">
                          <div className="flex items-center justify-center gap-2 text-xs font-bold text-indigo-300 uppercase tracking-wider">
                            <Clock className="w-3.5 h-3.5 text-indigo-400" />
                            <span>
                              {shortBreakAfterThisPeriod.label || 'Short Break'} ({shortBreakAfterThisPeriod.durationMinutes} mins)
                            </span>
                          </div>
                        </td>
                      </tr>
                    )}

                    {/* Lunch Divider Row */}
                    {isLunchBreak && (
                      <tr className="bg-gradient-to-r from-amber-500/10 via-amber-500/20 to-amber-500/10 border-y border-amber-500/30">
                        <td colSpan={activeDays.length + 1} className="py-2.5 px-4 text-center">
                          <div className="flex items-center justify-center gap-2 text-xs font-bold text-amber-300 uppercase tracking-wider">
                            <Utensils className="w-4 h-4 text-amber-400" />
                            <span>
                              Lunch Break ({settings.lunchMinutes || 50} mins)
                              {lunchTimeRange ? ` • ${lunchTimeRange}` : ''}
                            </span>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        ) : (
          /* Days in Rows, Periods in Columns */
          <table className="w-full border-collapse min-w-[1050px]">
            <thead>
              <tr>
                <th className="w-32 p-3 bg-slate-950 border border-slate-800 text-xs font-bold text-slate-400 uppercase tracking-wider text-center">
                  Day
                </th>
                {calculatedPeriods.map((periodInfo) => {
                  const pNum = periodInfo.periodNumber;
                  const isLunchBreak = pNum === currentLunchAfter;
                  return (
                    <React.Fragment key={pNum}>
                      <th className="p-2.5 bg-slate-950 border border-slate-800 text-center font-mono min-w-[180px]">
                        <div className="font-bold text-xs text-slate-200">P{pNum}</div>
                        <div className="text-[10px] text-slate-400 font-sans mt-0.5">
                          {periodInfo.startTime} - {periodInfo.endTime}
                        </div>
                      </th>
                      {isLunchBreak && (
                        <th className="p-2 bg-amber-950/40 border border-amber-800/60 text-center w-24">
                          <div className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold text-amber-300 uppercase tracking-wider">
                            <Utensils className="w-3.5 h-3.5 text-amber-400" />
                            <span>Lunch</span>
                          </div>
                        </th>
                      )}
                    </React.Fragment>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {activeDays.map((day) => (
                <tr key={day}>
                  <td className="p-3 bg-slate-950/80 border border-slate-800 text-center font-bold text-sm text-slate-200">
                    {DAY_LABELS[day]}
                  </td>
                  {calculatedPeriods.map((periodInfo) => {
                    const pNum = periodInfo.periodNumber;
                    const isLunchBreak = pNum === currentLunchAfter;
                    const cellMeta = renderedGrid[day]?.[pNum];

                    return (
                      <React.Fragment key={pNum}>
                        {cellMeta?.rendered ? (
                          <td
                            colSpan={cellMeta.span && cellMeta.span > 1 ? cellMeta.span : undefined}
                            className="p-1.5 border border-slate-800/80 bg-slate-950/40 hover:bg-slate-900/60 transition min-w-[180px] h-24 align-top relative group"
                          >
                            {renderSlotCellContent(day, pNum)}
                          </td>
                        ) : null}
                        {isLunchBreak && (
                          <td className="p-1.5 bg-amber-950/20 border border-amber-800/30 text-center align-middle">
                            <span className="text-[10px] font-semibold text-amber-400/80 uppercase tracking-wider block">
                              Break
                            </span>
                          </td>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Lunch Change Confirmation Modal */}
      {pendingLunchPeriod !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <h3 className="font-bold text-base text-white flex items-center gap-2">
              <Utensils className="w-5 h-5 text-amber-400" />
              <span>Change Lunch Position</span>
            </h3>
            <p className="text-xs text-slate-300">
              Move lunch break to after <strong>Period {pendingLunchPeriod}</strong> for batch{' '}
              <strong>{timetable.batchCode}</strong>.
            </p>

            {lunchChangeError && (
              <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/30 text-rose-300 text-xs">
                <p className="font-semibold">{lunchChangeError}</p>
                {lunchConflicts.length > 0 && (
                  <ul className="list-disc list-inside mt-1.5 space-y-0.5 text-[11px]">
                    {lunchConflicts.map((c, i) => (
                      <li key={i}>{c.message || JSON.stringify(c)}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Apply From Date
              </label>
              <input
                type="date"
                min={tomorrowStr}
                value={lunchApplyFrom}
                onChange={(e) => setLunchApplyFrom(e.target.value)}
                required
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Lectures on or after this date will be shifted to match the new period timings.
              </p>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setPendingLunchPeriod(null)}
                className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmLunchChange}
                disabled={isUpdatingTimetable}
                className="px-4 py-2 rounded-xl text-sm font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition flex items-center gap-2 disabled:opacity-50"
              >
                {isUpdatingTimetable && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Apply Change</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Activation Modal */}
      {activationModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <h3 className="font-bold text-base text-white flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-emerald-400" />
              <span>Activate Timetable</span>
            </h3>
            <p className="text-xs text-slate-300">
              Activating this timetable will generate scheduled lectures for batch{' '}
              <strong>{timetable.batchCode}</strong>.
            </p>

            {activationError && (
              <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/30 text-rose-300 text-xs">
                {activationError}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Activate From Date
              </label>
              <input
                type="date"
                value={activationDate}
                onChange={(e) => setActivationDate(e.target.value)}
                required
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setActivationModalOpen(false)}
                className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleActivateTimetable}
                disabled={isActivating}
                className="px-4 py-2 rounded-xl text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition flex items-center gap-2 disabled:opacity-50"
              >
                {isActivating && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{isDraft ? 'Confirm Activation' : 'Confirm Apply'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Slot Editor Modal */}
      {slotModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl">
            <div className="p-5 border-b border-slate-800 flex items-center justify-between">
              <h3 className="font-bold text-base text-white">
                {slotModal.slotId ? 'Edit Timetable Slot' : 'Add Timetable Slot'} •{' '}
                {DAY_LABELS[slotModal.dayOfWeek]} P{slotModal.periodNumber}
              </h3>
              <button
                type="button"
                onClick={() => setSlotModal((prev) => ({ ...prev, isOpen: false }))}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSlot} className="p-6 space-y-4">
              {modalError && (
                <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/30 text-rose-300 text-xs">
                  <p className="font-semibold">{modalError}</p>
                  {modalConflictList.length > 0 && (
                    <ul className="list-disc list-inside mt-1.5 space-y-0.5 text-[11px]">
                      {modalConflictList.map((c, i) => (
                        <li key={i}>{c.message || JSON.stringify(c)}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* 1. Subject Picker */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-300">
                    Subject <span className="text-rose-400">*</span>
                  </label>
                  {timetable.batchGroupId ? (
                    <span className="text-[10px] font-semibold text-indigo-300 bg-indigo-500/10 px-2 py-0.5 rounded border border-indigo-500/20">
                      Restricted to {timetable.batchGroupName || 'Group'} Subjects
                    </span>
                  ) : (
                    <span className="text-[10px] font-semibold text-slate-400 bg-slate-800 px-2 py-0.5 rounded">
                      Unsegregated (All Subjects)
                    </span>
                  )}
                </div>

                {availableSubjects.length === 0 ? (
                  <div className="p-3 rounded-xl bg-amber-950/30 border border-amber-500/30 text-amber-300 text-xs space-y-2">
                    <p>
                      This batch&apos;s group ({timetable.batchGroupName || 'Group'}) currently has no subjects in its list.
                    </p>
                    <Link
                      to="/batch-groups?tab=curriculum"
                      className="inline-flex items-center gap-1 font-semibold text-indigo-400 hover:underline"
                    >
                      <span>Open Group Subjects page to assign subjects</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <select
                      value={slotModal.subjectId}
                      onChange={(e) => setSlotModal((prev) => ({ ...prev, subjectId: e.target.value }))}
                      required
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
                    >
                      {availableSubjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.code}{s.shortName ? ` (${s.shortName})` : ''} • {s.name}
                        </option>
                      ))}
                    </select>

                    {timetable.batchGroupId && (
                      <div className="flex items-center justify-between pt-1">
                        <button
                          type="button"
                          onClick={() => setIsAddGroupSubjectOpen(!isAddGroupSubjectOpen)}
                          className="text-xs text-indigo-400 hover:text-indigo-300 font-semibold flex items-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add to this group&apos;s subjects</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Inline "Add to this group's subjects" form */}
                {isAddGroupSubjectOpen && timetable.batchGroupId && (
                  <div className="mt-2.5 p-3 rounded-xl bg-slate-950/80 border border-indigo-500/30 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-indigo-300">
                        Add Catalog Subject to {timetable.batchGroupName || 'Group'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setIsAddGroupSubjectOpen(false)}
                        className="text-slate-400 hover:text-white"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {addGroupSubjectError && (
                      <p className="text-[11px] text-rose-400">{addGroupSubjectError}</p>
                    )}

                    <div className="flex gap-2">
                      <select
                        value={newGroupSubjectId}
                        onChange={(e) => setNewGroupSubjectId(e.target.value)}
                        className="flex-1 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
                      >
                        <option value="">Select subject to add...</option>
                        {unassignedCatalogSubjects.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.code} - {s.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={handleAddSubjectToGroup}
                        disabled={!newGroupSubjectId || isAddingSubjectToGroup}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition disabled:opacity-50 flex items-center gap-1"
                      >
                        {isAddingSubjectToGroup && <Loader2 className="w-3 h-3 animate-spin" />}
                        <span>Add</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* 2. Teacher Picker */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Faculty Member <span className="text-rose-400">*</span>
                </label>
                <TeacherSelect
                  value={slotModal.teacherId}
                  onChange={(tId) => setSlotModal((prev) => ({ ...prev, teacherId: tId }))}
                  departmentId={selectedSubjectObj?.departmentId || undefined}
                  placeholder="Choose faculty member..."
                />
              </div>

              {/* Grid properties: Duration, Kind, SubGroup, Room */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Duration (Periods)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={4}
                    value={slotModal.durationPeriods}
                    onChange={(e) =>
                      setSlotModal((prev) => ({
                        ...prev,
                        durationPeriods: Number(e.target.value),
                      }))
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Slot Kind
                  </label>
                  <select
                    value={slotModal.kind}
                    onChange={(e) =>
                      setSlotModal((prev) => ({ ...prev, kind: e.target.value as SlotKind }))
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
                  >
                    <option value={SlotKind.LECTURE}>Lecture</option>
                    <option value={SlotKind.LAB}>Lab</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Room / Lab Code (Max 20 chars)
                  </label>
                  <input
                    type="text"
                    maxLength={20}
                    placeholder="e.g. KC-204, Lab-4"
                    value={slotModal.room}
                    onChange={(e) => setSlotModal((prev) => ({ ...prev, room: e.target.value }))}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                {/* Target Audience / Group Selection */}
                <div className="col-span-2 space-y-3 p-3.5 bg-slate-950/70 border border-slate-800/80 rounded-xl">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-semibold text-slate-200">
                      Target Students / Group Selection
                    </label>
                    {slotModal.targetType === 'GROUPS' && slotModal.selectedGroups.length > 0 && (
                      <span className="text-[11px] font-mono font-bold text-indigo-400 bg-indigo-500/10 px-2 py-0.5 rounded-md border border-indigo-500/20">
                        {slotModal.selectedGroups.length === 1
                          ? `Group: ${slotModal.selectedGroups[0]}`
                          : `Combined Groups: ${slotModal.selectedGroups.join(' + ')}`}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setSlotModal((prev) => ({
                          ...prev,
                          targetType: 'ALL',
                          selectedGroups: [],
                          sectionPartition: '',
                          sectionCode: '',
                        }))
                      }
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer border ${
                        slotModal.targetType === 'ALL'
                          ? 'bg-indigo-600 text-white border-indigo-500 shadow-md shadow-indigo-600/20'
                          : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                      }`}
                    >
                      Entire Batch (Whole Class)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSlotModal((prev) => ({
                          ...prev,
                          targetType: 'GROUPS',
                          selectedGroups:
                            prev.selectedGroups.length > 0 ? prev.selectedGroups : ['G1'],
                          sectionPartition: prev.sectionPartition || 'LAB',
                        }));
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer border ${
                        slotModal.targetType === 'GROUPS'
                          ? 'bg-indigo-600 text-white border-indigo-500 shadow-md shadow-indigo-600/20'
                          : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                      }`}
                    >
                      Specific Group(s)
                    </button>
                  </div>

                  {slotModal.targetType === 'ALL' ? (
                    <p className="text-[11px] text-slate-400 italic">
                      This lecture/lab period applies to the whole batch.
                    </p>
                  ) : (
                    <div className="space-y-2.5 pt-1">
                      <div className="flex items-center justify-between text-[11px] text-slate-400">
                        <span>Check one or multiple groups that will attend this session:</span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {allAvailableGroups.map((grp) => {
                          const isSelected = slotModal.selectedGroups.includes(grp.code);
                          return (
                            <button
                              key={grp.code}
                              type="button"
                              onClick={() => {
                                setSlotModal((prev) => {
                                  const exists = prev.selectedGroups.includes(grp.code);
                                  const next = exists
                                    ? prev.selectedGroups.filter((g) => g !== grp.code)
                                    : [...prev.selectedGroups, grp.code];
                                  return { ...prev, selectedGroups: next };
                                });
                              }}
                              className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition cursor-pointer flex items-center gap-2 border ${
                                isSelected
                                  ? 'bg-purple-600 text-white border-purple-500 shadow-md shadow-purple-600/25 ring-1 ring-purple-400'
                                  : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700 hover:bg-slate-850'
                              }`}
                            >
                              <div
                                className={`w-3.5 h-3.5 rounded flex items-center justify-center text-[10px] border transition ${
                                  isSelected
                                    ? 'bg-white text-purple-700 border-white font-black'
                                    : 'border-slate-600 bg-slate-950'
                                }`}
                              >
                                {isSelected ? '✓' : ''}
                              </div>
                              <span>{grp.code}</span>
                              {grp.studentCount !== undefined && (
                                <span
                                  className={`text-[10px] ${
                                    isSelected ? 'text-purple-200' : 'text-slate-500'
                                  }`}
                                >
                                  ({grp.studentCount} sts)
                                </span>
                              )}
                            </button>
                          );
                        })}

                        {/* Quick inline custom group add */}
                        {showAddInlineGroup ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              maxLength={20}
                              value={inlineGroupInput}
                              onChange={(e) => setInlineGroupInput(e.target.value.toUpperCase())}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  const clean = inlineGroupInput.trim().toUpperCase();
                                  if (clean) {
                                    setSlotModal((prev) => ({
                                      ...prev,
                                      selectedGroups: Array.from(
                                        new Set([...prev.selectedGroups, clean]),
                                      ),
                                    }));
                                    setInlineGroupInput('');
                                    setShowAddInlineGroup(false);
                                  }
                                }
                              }}
                              placeholder="e.g. DV1"
                              className="w-24 bg-slate-950 border border-indigo-500 rounded-lg px-2.5 py-1 text-xs text-white uppercase font-mono focus:outline-none"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const clean = inlineGroupInput.trim().toUpperCase();
                                if (clean) {
                                  setSlotModal((prev) => ({
                                    ...prev,
                                    selectedGroups: Array.from(
                                      new Set([...prev.selectedGroups, clean]),
                                    ),
                                  }));
                                  setInlineGroupInput('');
                                  setShowAddInlineGroup(false);
                                }
                              }}
                              className="px-2 py-1 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-lg"
                            >
                              Add
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setShowAddInlineGroup(false);
                                setInlineGroupInput('');
                              }}
                              className="px-2 py-1 text-xs text-slate-400 hover:text-white"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setShowAddInlineGroup(true)}
                            className="px-2.5 py-1.5 rounded-xl text-xs text-slate-400 hover:text-white bg-slate-900 border border-dashed border-slate-700 hover:border-slate-500 transition cursor-pointer flex items-center gap-1"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Add Group</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Modal Actions */}
              <div className="pt-4 border-t border-slate-800 flex items-center justify-between">
                <div>
                  {slotModal.slotId && (
                    !isConfirmingDelete ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setIsConfirmingDelete(true);
                        }}
                        disabled={isRemoving}
                        className="px-3.5 py-2 rounded-xl text-xs font-semibold text-rose-400 hover:bg-rose-500/10 transition flex items-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>Delete Slot</span>
                      </button>
                    ) : (
                      <div className="flex items-center gap-2 bg-rose-500/10 border border-rose-500/30 px-3 py-1.5 rounded-xl">
                        <span className="text-xs text-rose-300 font-medium">Delete slot?</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            handleDeleteSlot();
                          }}
                          disabled={isRemoving}
                          className="px-2.5 py-1 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white transition flex items-center gap-1 cursor-pointer"
                        >
                          {isRemoving && <Loader2 className="w-3 h-3 animate-spin" />}
                          <span>Yes, Delete</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setIsConfirmingDelete(false);
                          }}
                          disabled={isRemoving}
                          className="px-2 py-1 rounded-lg text-xs font-medium text-slate-400 hover:text-white transition cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    )
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSlotModal((prev) => ({ ...prev, isOpen: false }))}
                    className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-400 hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isAdding || isUpdating}
                    className="px-4 py-2 rounded-xl text-sm font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition flex items-center gap-2 disabled:opacity-50"
                  >
                    {(isAdding || isUpdating) && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>Save Slot</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Day Timings Modal */}
      <DayTimingsModal
        isOpen={isDayTimingsOpen}
        onClose={() => {
          setIsDayTimingsOpen(false);
          refetchDaySettings();
          if (onRefresh) onRefresh();
        }}
      />

      {/* Delete Timetable Confirmation Modal */}
      {isDeleteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-base text-white">Delete Timetable</h3>
                <p className="text-xs text-slate-400">
                  {timetable.name} ({timetable.batchCode})
                </p>
              </div>
            </div>

            {deleteError && (
              <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/30 text-rose-300 text-xs">
                {deleteError}
              </div>
            )}

            <div className="text-xs text-slate-300 space-y-2 bg-slate-950/60 p-3.5 rounded-xl border border-slate-800/80">
              <p>
                Are you sure you want to permanently delete this timetable?
              </p>
              <p className="text-rose-400/90 font-medium">
                • This will remove all {timetable.slots?.length || 0} scheduled periods from this timetable.
              </p>
              <p className="text-slate-500 text-[11px]">
                Note: Active timetables cannot be deleted. Only Draft or Archived timetables can be removed.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setIsDeleteModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteTimetable}
                disabled={isDeletingTimetable}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white shadow-md transition flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {isDeletingTimetable && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Confirm Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
