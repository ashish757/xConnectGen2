import React, { useState, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Boxes,
  Plus,
  Search,
  Edit2,
  Loader2,
  AlertCircle,
  X,
  CheckCircle2,
  XCircle,
  BookOpen,
  ArrowLeftRight,
  Check,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  FlaskConical,
} from 'lucide-react';
import {
  useGetBatchGroupsQuery,
  useCreateBatchGroupMutation,
  useUpdateBatchGroupMutation,
  useSetBatchGroupStatusMutation,
  useGetBranchesQuery,
  useGetGroupSubjectsQuery,
  useGetSubjectsQuery,
  useSetGroupSubjectsMutation,
  useSwapGroupSubjectsMutation,
  useGetInvalidSlotsReportQuery,
} from '../api/apiSlice';
import { BatchGroupStatus, SubjectType, type BatchGroupResponse } from '@xconnect/contracts';

export const BatchGroupsPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') === 'curriculum' ? 'curriculum' : 'groups';

  const setActiveTab = (tab: 'groups' | 'curriculum') => {
    if (tab === 'groups') {
      searchParams.delete('tab');
      setSearchParams(searchParams);
    } else {
      setSearchParams({ tab: 'curriculum' });
    }
  };

  // --- TAB 1: BATCH GROUPS DIRECTORY STATE ---
  const [search, setSearch] = useState('');
  const [branchFilter, setBranchFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<BatchGroupResponse | null>(null);

  // Form states
  const [name, setName] = useState('');
  const [branchId, setBranchId] = useState('');
  const [prePopulateCoreSubjects, setPrePopulateCoreSubjects] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Confirmation dialog for status toggle
  const [confirmToggleGroup, setConfirmToggleGroup] = useState<BatchGroupResponse | null>(null);
  const [toggleError, setToggleError] = useState<string | null>(null);

  // --- TAB 2: GROUP CURRICULUM STATE ---
  const [curriculumSearchQuery, setCurriculumSearchQuery] = useState('');
  const [groupSelections, setGroupSelections] = useState<Record<string, string[]>>({});
  const [cardSearch, setCardSearch] = useState<Record<string, string>>({});
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<Record<string, string>>({});

  // Swap modal state
  const [isSwapModalOpen, setIsSwapModalOpen] = useState(false);
  const [swapGroup1Id, setSwapGroup1Id] = useState('');
  const [swapGroup2Id, setSwapGroup2Id] = useState('');
  const [swapError, setSwapError] = useState<string | null>(null);
  const [swapSuccess, setSwapSuccess] = useState<string | null>(null);

  // Expandable invalid slots report state
  const [isInvalidReportExpanded, setIsInvalidReportExpanded] = useState(false);

  // --- QUERIES & MUTATIONS ---
  const { data: branchesData } = useGetBranchesQuery({ pageSize: 100 });
  const { data: groupSubjectsViews, refetch: refetchGroupSubjects } = useGetGroupSubjectsQuery();
  const { data: batchGroupsData, isLoading } = useGetBatchGroupsQuery({
    search: search || undefined,
    branchId: branchFilter || undefined,
    status: (statusFilter as BatchGroupStatus) || undefined,
  });
  const { data: subjectsData, isLoading: isLoadingSubjects } = useGetSubjectsQuery({
    active: true,
    pageSize: 200,
  });
  const { data: invalidReport, refetch: refetchInvalidReport } = useGetInvalidSlotsReportQuery();

  const [createBatchGroup, { isLoading: creating }] = useCreateBatchGroupMutation();
  const [updateBatchGroup, { isLoading: updating }] = useUpdateBatchGroupMutation();
  const [setBatchGroupStatus, { isLoading: settingStatus }] = useSetBatchGroupStatusMutation();
  const [setGroupSubjects, { isLoading: isSavingSubjects }] = useSetGroupSubjectsMutation();
  const [swapGroupSubjects, { isLoading: isSwapping }] = useSwapGroupSubjectsMutation();

  const branches = branchesData?.items || [];
  const groups = batchGroupsData?.items || [];
  const activeSubjects = useMemo(() => subjectsData?.items || [], [subjectsData?.items]);

  // Map of group id to subject count
  const subjectCountMap = useMemo(() => {
    const map = new Map<string, number>();
    if (groupSubjectsViews) {
      for (const g of groupSubjectsViews) {
        map.set(g.batchGroupId, g.subjects.length);
      }
    }
    return map;
  }, [groupSubjectsViews]);

  // Map batchGroupId to branch info
  const groupBranchMap = useMemo(() => {
    const map = new Map<string, { branchName?: string; branchCode?: string }>();
    if (batchGroupsData?.items) {
      for (const bg of batchGroupsData.items) {
        map.set(bg.id, {
          branchName: bg.branch?.name,
          branchCode: bg.branch?.code,
        });
      }
    }
    return map;
  }, [batchGroupsData?.items]);

  // Unified groups list for curriculum tab
  const curriculumGroupsList = useMemo(() => {
    const views = groupSubjectsViews ? [...groupSubjectsViews] : [];
    const existingGroupIds = new Set(views.map((v) => v.batchGroupId));

    if (batchGroupsData?.items) {
      for (const bg of batchGroupsData.items) {
        if (!existingGroupIds.has(bg.id)) {
          views.push({
            batchGroupId: bg.id,
            batchGroupName: bg.name,
            subjects: [],
          });
        }
      }
    }
    return views;
  }, [groupSubjectsViews, batchGroupsData?.items]);

  // Count how many groups each subject belongs to (to display Shared vs Exclusive tags)
  const subjectMembershipCount = useMemo(() => {
    const map = new Map<string, number>();
    for (const group of curriculumGroupsList) {
      const selected =
        groupSelections[group.batchGroupId] !== undefined
          ? groupSelections[group.batchGroupId]
          : group.subjects.map((s) => s.subjectId);
      for (const subId of selected) {
        map.set(subId, (map.get(subId) || 0) + 1);
      }
    }
    return map;
  }, [curriculumGroupsList, groupSelections]);

  const currentSelections = (groupId: string): string[] => {
    if (groupSelections[groupId] !== undefined) {
      return groupSelections[groupId];
    }
    const view = curriculumGroupsList.find((g) => g.batchGroupId === groupId);
    return view ? view.subjects.map((s) => s.subjectId) : [];
  };

  const handleToggleSubject = (groupId: string, subjectId: string) => {
    const existing = currentSelections(groupId);
    const updated = existing.includes(subjectId)
      ? existing.filter((id) => id !== subjectId)
      : [...existing, subjectId];
    setGroupSelections((prev) => ({ ...prev, [groupId]: updated }));
  };

  const handleSelectAllActive = (groupId: string) => {
    const allActiveIds = activeSubjects.map((s) => s.id);
    setGroupSelections((prev) => ({ ...prev, [groupId]: allActiveIds }));
  };

  const handleClearAll = (groupId: string) => {
    setGroupSelections((prev) => ({ ...prev, [groupId]: [] }));
  };

  const handleSaveGroup = async (groupId: string) => {
    const selectedIds = currentSelections(groupId);
    try {
      await setGroupSubjects({
        batchGroupId: groupId,
        subjectIds: selectedIds,
      }).unwrap();
      setSaveSuccessMsg((prev) => ({ ...prev, [groupId]: 'Saved successfully!' }));
      setTimeout(() => {
        setSaveSuccessMsg((prev) => {
          const next = { ...prev };
          delete next[groupId];
          return next;
        });
      }, 3000);
      refetchGroupSubjects();
      refetchInvalidReport();
    } catch (err: any) {
      alert(err?.data?.message || 'Failed to save group subjects.');
    }
  };

  const handleOpenCreate = () => {
    setName('');
    setBranchId(branches[0]?.id || '');
    setPrePopulateCoreSubjects(true);
    setErrorMsg(null);
    setIsCreateModalOpen(true);
  };

  const handleOpenEdit = (group: BatchGroupResponse) => {
    setEditingGroup(group);
    setName(group.name);
    setBranchId(group.branchId || '');
    setErrorMsg(null);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!name.trim()) {
      setErrorMsg('Batch group name is required');
      return;
    }

    try {
      const created = await createBatchGroup({
        name: name.trim(),
        branchId: branchId || undefined,
      }).unwrap();

      // If user opted to pre-populate with active subjects (default behavior)
      if (prePopulateCoreSubjects && created?.id && activeSubjects.length > 0) {
        try {
          await setGroupSubjects({
            batchGroupId: created.id,
            subjectIds: activeSubjects.map((s) => s.id),
          }).unwrap();
          refetchGroupSubjects();
        } catch {
          // ignore if secondary link fails
        }
      }

      setIsCreateModalOpen(false);
    } catch (err: any) {
      setErrorMsg(err?.data?.message || err?.data?.code || 'Failed to create batch group');
    }
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGroup) return;
    setErrorMsg(null);

    if (!name.trim()) {
      setErrorMsg('Batch group name is required');
      return;
    }

    try {
      await updateBatchGroup({
        id: editingGroup.id,
        name: name.trim(),
        branchId: branchId || undefined,
      }).unwrap();
      setEditingGroup(null);
    } catch (err: any) {
      setErrorMsg(err?.data?.message || err?.data?.code || 'Failed to update batch group');
    }
  };

  const handleConfirmStatusToggle = async () => {
    if (!confirmToggleGroup) return;
    setToggleError(null);

    const nextStatus =
      confirmToggleGroup.status === BatchGroupStatus.ACTIVE
        ? BatchGroupStatus.INACTIVE
        : BatchGroupStatus.ACTIVE;

    try {
      await setBatchGroupStatus({
        id: confirmToggleGroup.id,
        status: nextStatus,
      }).unwrap();
      setConfirmToggleGroup(null);
    } catch (err: any) {
      setToggleError(
        err?.data?.message || err?.data?.code || 'Failed to update batch group status',
      );
    }
  };

  // Swap modal handlers
  const handleOpenSwap = () => {
    if (curriculumGroupsList.length >= 2) {
      setSwapGroup1Id(curriculumGroupsList[0].batchGroupId);
      setSwapGroup2Id(curriculumGroupsList[1].batchGroupId);
    } else {
      setSwapGroup1Id('');
      setSwapGroup2Id('');
    }
    setSwapError(null);
    setSwapSuccess(null);
    setIsSwapModalOpen(true);
  };

  const handleConfirmSwap = async () => {
    if (!swapGroup1Id || !swapGroup2Id || swapGroup1Id === swapGroup2Id) {
      setSwapError('Please choose two distinct batch groups.');
      return;
    }
    setSwapError(null);
    try {
      await swapGroupSubjects({
        group1Id: swapGroup1Id,
        group2Id: swapGroup2Id,
      }).unwrap();
      setSwapSuccess('Successfully swapped subjects between the two groups.');
      setGroupSelections({});
      refetchGroupSubjects();
      refetchInvalidReport();
      setTimeout(() => {
        setIsSwapModalOpen(false);
      }, 1500);
    } catch (err: any) {
      setSwapError(err?.data?.message || 'Failed to swap group subjects.');
    }
  };

  // Filter groups in curriculum tab
  const filteredCurriculumGroups = useMemo(() => {
    if (!curriculumSearchQuery.trim()) return curriculumGroupsList;
    const q = curriculumSearchQuery.toLowerCase();
    return curriculumGroupsList.filter((g) => {
      const branch = groupBranchMap.get(g.batchGroupId);
      return (
        g.batchGroupName.toLowerCase().includes(q) ||
        branch?.branchName?.toLowerCase().includes(q) ||
        branch?.branchCode?.toLowerCase().includes(q)
      );
    });
  }, [curriculumGroupsList, curriculumSearchQuery, groupBranchMap]);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2.5">
            <Boxes className="w-7 h-7 text-indigo-400" />
            <span>Batch Groups & Curriculum</span>
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Manage branch subgroups and curate their subject offerings. Core subjects are shared across groups by default.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {activeTab === 'groups' ? (
            <button
              onClick={handleOpenCreate}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition shadow-lg shadow-indigo-600/25 shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Batch Group</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleOpenSwap}
              disabled={curriculumGroupsList.length < 2}
              className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-indigo-600/20 text-indigo-300 border border-indigo-500/30 hover:bg-indigo-600/30 disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer"
            >
              <ArrowLeftRight className="w-4 h-4" />
              <span>Swap Group Subjects</span>
            </button>
          )}
        </div>
      </div>

      {/* Modern Tab Selector */}
      <div className="flex items-center gap-2 border-b border-slate-800/80 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('groups')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
            activeTab === 'groups'
              ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20'
              : 'bg-slate-900/60 text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-slate-800'
          }`}
        >
          <Boxes className="w-4 h-4" />
          <span>Batch Groups Directory</span>
          <span
            className={`px-2 py-0.5 rounded-full text-xs font-mono ${
              activeTab === 'groups' ? 'bg-indigo-700 text-white' : 'bg-slate-800 text-slate-400'
            }`}
          >
            {groups.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('curriculum')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
            activeTab === 'curriculum'
              ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20'
              : 'bg-slate-900/60 text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-slate-800'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span>Group Curriculum & Subjects</span>
          {invalidReport && invalidReport.count > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500 text-black">
              {invalidReport.count} flagged
            </span>
          )}
        </button>
      </div>

      {/* ========================================================= */}
      {/* TAB 1: BATCH GROUPS DIRECTORY */}
      {/* ========================================================= */}
      {activeTab === 'groups' && (
        <div className="space-y-4">
          {/* Filters Toolbar */}
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                placeholder="Search batch groups by name..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full bg-slate-900/60 border border-slate-800 rounded-xl pl-9 pr-4 py-2 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div className="w-full sm:w-52">
              <select
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                className="w-full bg-slate-900/60 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
              >
                <option value="">All Branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
            </div>

            <div className="w-full sm:w-40">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full bg-slate-900/60 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
              >
                <option value="">All Statuses</option>
                <option value={BatchGroupStatus.ACTIVE}>Active</option>
                <option value={BatchGroupStatus.INACTIVE}>Inactive</option>
              </select>
            </div>
          </div>

          {/* Table */}
          <div className="bg-slate-900/60 rounded-2xl border border-slate-800/80 overflow-hidden">
            {isLoading ? (
              <div className="p-12 text-center text-slate-400 flex items-center justify-center gap-3">
                <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
                <span>Loading batch groups...</span>
              </div>
            ) : groups.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm text-slate-300">
                  <thead className="bg-slate-900/80 text-xs uppercase text-slate-400 font-semibold border-b border-slate-800/80">
                    <tr>
                      <th className="py-3 px-4">Group Name</th>
                      <th className="py-3 px-4">Branch</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-center">Batches</th>
                      <th className="py-3 px-4 text-center">Group Subjects</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {groups.map((group) => {
                      const subjectCount = subjectCountMap.get(group.id) || 0;
                      const batchCount = group.activeBatchesCount || 0;

                      return (
                        <tr key={group.id} className="hover:bg-slate-800/30 transition">
                          <td className="py-3.5 px-4 font-semibold text-white flex items-center gap-2">
                            <Boxes className="w-4 h-4 text-indigo-400 shrink-0" />
                            <span>{group.name}</span>
                          </td>

                          <td className="py-3.5 px-4">
                            {group.branch ? (
                              <div className="flex items-center gap-1.5">
                                <span className="font-semibold text-slate-200">
                                  {group.branch.code}
                                </span>
                                <span className="text-xs text-slate-400">
                                  ({group.branch.name})
                                </span>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-500 italic">No branch linked</span>
                            )}
                          </td>

                          <td className="py-3.5 px-4">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                                group.status === BatchGroupStatus.ACTIVE
                                  ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                                  : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                              }`}
                            >
                              {group.status === BatchGroupStatus.ACTIVE ? (
                                <CheckCircle2 className="w-3 h-3" />
                              ) : (
                                <XCircle className="w-3 h-3" />
                              )}
                              <span>{group.status}</span>
                            </span>
                          </td>

                          <td className="py-3.5 px-4 text-center">
                            <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 border border-slate-700/50">
                              {batchCount}
                            </span>
                          </td>

                          <td className="py-3.5 px-4 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                setCurriculumSearchQuery(group.name);
                                setActiveTab('curriculum');
                              }}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-indigo-950/40 hover:bg-indigo-900/50 text-indigo-300 border border-indigo-500/30 transition cursor-pointer"
                              title="Curate subjects for this group"
                            >
                              <BookOpen className="w-3.5 h-3.5 text-indigo-400" />
                              <span>{subjectCount} Subjects</span>
                            </button>
                          </td>

                          <td className="py-3.5 px-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                onClick={() => {
                                  setCurriculumSearchQuery(group.name);
                                  setActiveTab('curriculum');
                                }}
                                className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 transition flex items-center gap-1 cursor-pointer"
                                title="Manage subject list"
                              >
                                <BookOpen className="w-3.5 h-3.5" />
                                <span>Curriculum</span>
                              </button>
                              <button
                                onClick={() => handleOpenEdit(group)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                                title="Edit group"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => {
                                  setConfirmToggleGroup(group);
                                  setToggleError(null);
                                }}
                                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                                  group.status === BatchGroupStatus.ACTIVE
                                    ? 'text-rose-400 hover:bg-rose-500/10'
                                    : 'text-emerald-400 hover:bg-emerald-500/10'
                                }`}
                              >
                                {group.status === BatchGroupStatus.ACTIVE ? 'Deactivate' : 'Reactivate'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="py-16 text-center text-slate-500 text-sm">
                No batch groups found. Click &quot;Add Batch Group&quot; to create one under a branch.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 2: GROUP CURRICULUM & SUBJECTS */}
      {/* ========================================================= */}
      {activeTab === 'curriculum' && (
        <div className="space-y-6">
          {/* Invalid Slots Banner */}
          {invalidReport && invalidReport.count > 0 && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-950/20 p-4 text-amber-200">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-amber-100">
                      {invalidReport.count} timetable slot{invalidReport.count > 1 ? 's have' : ' has'} subjects outside their batch&apos;s group list
                    </p>
                    <p className="text-xs text-amber-300/80 mt-0.5">
                      These existing slots are flagged for review. Add the missing subjects to the respective group&apos;s subject list or update the slots.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsInvalidReportExpanded(!isInvalidReportExpanded)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/30 transition shrink-0 cursor-pointer"
                >
                  <span>{isInvalidReportExpanded ? 'Hide Details' : 'View Details'}</span>
                  {isInvalidReportExpanded ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>

              {isInvalidReportExpanded && (
                <div className="mt-3 pt-3 border-t border-amber-500/20 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-amber-500/20 text-amber-300">
                        <th className="py-1 px-2 font-semibold">Timetable</th>
                        <th className="py-1 px-2 font-semibold">Batch</th>
                        <th className="py-1 px-2 font-semibold">Group</th>
                        <th className="py-1 px-2 font-semibold">Day / Period</th>
                        <th className="py-1 px-2 font-semibold">Subject</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-amber-500/10">
                      {invalidReport.invalidSlots.map((slot) => (
                        <tr key={slot.slotId}>
                          <td className="py-1.5 px-2 font-medium text-amber-100">
                            {slot.timetableName}
                          </td>
                          <td className="py-1.5 px-2">{slot.batchCode}</td>
                          <td className="py-1.5 px-2">{slot.batchGroupName || 'None'}</td>
                          <td className="py-1.5 px-2">
                            Day {slot.dayOfWeek}, P{slot.periodNumber}
                          </td>
                          <td className="py-1.5 px-2 font-semibold text-rose-300">
                            {slot.subjectCode} - {slot.subjectName}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Search Filter Across Groups */}
          <div className="flex items-center gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                placeholder="Search group name or branch..."
                value={curriculumSearchQuery}
                onChange={(e) => setCurriculumSearchQuery(e.target.value)}
                className="w-full bg-slate-900/60 border border-slate-800 rounded-xl pl-9 pr-4 py-2 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
              />
            </div>
            {curriculumSearchQuery && (
              <button
                type="button"
                onClick={() => setCurriculumSearchQuery('')}
                className="px-3 py-2 text-xs text-slate-400 hover:text-white bg-slate-900 border border-slate-800 rounded-xl cursor-pointer"
              >
                Clear Search
              </button>
            )}
          </div>

          {/* Group Cards Grid */}
          {isLoadingSubjects ? (
            <div className="flex items-center justify-center p-12 text-slate-400">
              <Loader2 className="w-8 h-8 animate-spin text-indigo-500" />
              <span className="ml-3 text-sm">Loading curriculum subjects...</span>
            </div>
          ) : filteredCurriculumGroups.length === 0 ? (
            <div className="text-center p-12 bg-slate-900/40 rounded-2xl border border-slate-800/80">
              <Boxes className="w-12 h-12 text-slate-600 mx-auto mb-3" />
              <h3 className="text-base font-semibold text-slate-300">No batch groups found</h3>
              <p className="text-sm text-slate-500 mt-1">
                Create a batch group in the Directory tab first.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
              {filteredCurriculumGroups.map((group) => {
                const branch = groupBranchMap.get(group.batchGroupId);
                const selectedIds = currentSelections(group.batchGroupId);
                const cardFilter = (cardSearch[group.batchGroupId] || '').toLowerCase();
                const filteredSubjects = activeSubjects.filter((s) => {
                  if (!cardFilter) return true;
                  return (
                    s.code.toLowerCase().includes(cardFilter) ||
                    s.name.toLowerCase().includes(cardFilter)
                  );
                });

                return (
                  <div
                    key={group.batchGroupId}
                    className="bg-slate-900/60 rounded-2xl border border-slate-800/80 overflow-hidden flex flex-col shadow-lg"
                  >
                    {/* Card Header */}
                    <div className="p-4 border-b border-slate-800/80 bg-slate-900/80 flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-semibold text-slate-100 text-base">
                            {group.batchGroupName}
                          </h3>
                          {branch?.branchCode && (
                            <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                              {branch.branchCode}
                            </span>
                          )}
                        </div>
                        {branch?.branchName && (
                          <p className="text-xs text-slate-400 mt-0.5">{branch.branchName}</p>
                        )}
                      </div>
                      <div className="text-right">
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 border border-slate-700/50">
                          {selectedIds.length} {selectedIds.length === 1 ? 'Subject' : 'Subjects'}
                        </span>
                      </div>
                    </div>

                    {/* Quick Batch Actions & Filter */}
                    <div className="p-2.5 border-b border-slate-800/50 bg-slate-950/40 flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleSelectAllActive(group.batchGroupId)}
                          className="text-[11px] font-semibold text-indigo-400 hover:text-indigo-300 hover:underline cursor-pointer"
                        >
                          Select All Core
                        </button>
                        <span className="text-slate-600">|</span>
                        <button
                          type="button"
                          onClick={() => handleClearAll(group.batchGroupId)}
                          className="text-[11px] font-semibold text-slate-400 hover:text-slate-300 hover:underline cursor-pointer"
                        >
                          Clear
                        </button>
                      </div>

                      <div className="relative flex-1 max-w-[150px]">
                        <Search className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2 text-slate-500" />
                        <input
                          type="text"
                          placeholder="Filter..."
                          value={cardSearch[group.batchGroupId] || ''}
                          onChange={(e) =>
                            setCardSearch((prev) => ({
                              ...prev,
                              [group.batchGroupId]: e.target.value,
                            }))
                          }
                          className="w-full bg-slate-950 border border-slate-800 rounded-md pl-6 pr-2 py-1 text-[11px] text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                        />
                      </div>
                    </div>

                    {/* Subjects Multi-select List */}
                    <div className="p-3 flex-1 overflow-y-auto max-h-72 space-y-1 divide-y divide-slate-800/30">
                      {filteredSubjects.length === 0 ? (
                        <p className="text-xs text-slate-500 text-center py-4">
                          No matching active subjects
                        </p>
                      ) : (
                        filteredSubjects.map((sub) => {
                          const isSelected = selectedIds.includes(sub.id);
                          const memberCount = subjectMembershipCount.get(sub.id) || 0;
                          const isShared = memberCount > 1;

                          return (
                            <label
                              key={sub.id}
                              className={`flex items-center gap-2.5 px-2 py-1.5 rounded-lg cursor-pointer text-xs transition ${
                                isSelected
                                  ? 'bg-indigo-600/10 text-indigo-200'
                                  : 'text-slate-300 hover:bg-slate-800/50'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => handleToggleSubject(group.batchGroupId, sub.id)}
                                className="rounded border-slate-700 text-indigo-600 focus:ring-0 focus:ring-offset-0 bg-slate-950/60"
                              />
                              <div className="flex-1 min-w-0 flex items-center gap-1.5">
                                <span className="font-semibold text-slate-200 shrink-0 font-mono">
                                  {sub.code}
                                </span>
                                <span className="text-slate-400 truncate">{sub.name}</span>

                                {sub.type === SubjectType.LAB && (
                                  <span className="px-1.5 py-0.2 rounded text-[9px] font-bold uppercase bg-purple-500/20 text-purple-300 border border-purple-500/30 shrink-0 flex items-center gap-0.5">
                                    <FlaskConical className="w-2.5 h-2.5" />
                                    <span>LAB</span>
                                  </span>
                                )}

                                {isSelected && (
                                  <span
                                    className={`ml-auto text-[9px] px-1.5 py-0.5 rounded font-semibold uppercase shrink-0 ${
                                      isShared
                                        ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                                        : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                                    }`}
                                  >
                                    {isShared ? 'Shared' : 'Exclusive'}
                                  </span>
                                )}
                              </div>
                            </label>
                          );
                        })
                      )}
                    </div>

                    {/* Card Footer with Save button */}
                    <div className="p-3 border-t border-slate-800/80 bg-slate-900/40 flex items-center justify-between">
                      <div>
                        {saveSuccessMsg[group.batchGroupId] && (
                          <span className="text-xs font-semibold text-emerald-400 flex items-center gap-1">
                            <Check className="w-3.5 h-3.5" />
                            <span>{saveSuccessMsg[group.batchGroupId]}</span>
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleSaveGroup(group.batchGroupId)}
                        disabled={isSavingSubjects}
                        className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition shadow-sm disabled:opacity-50 cursor-pointer"
                      >
                        {isSavingSubjects ? 'Saving...' : 'Save Curriculum'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========================================================= */}
      {/* MODALS */}
      {/* ========================================================= */}

      {/* Swap Modal */}
      {isSwapModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl">
            <div className="p-5 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ArrowLeftRight className="w-5 h-5 text-indigo-400" />
                <h3 className="font-bold text-base text-white">Swap Group Subject Lists</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsSwapModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              <p className="text-xs text-slate-400">
                Atomically exchange the subject lists between two groups. This is typically used when rotating semester offerings between two batch groups.
              </p>

              {swapError && (
                <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/30 text-rose-300 text-xs">
                  {swapError}
                </div>
              )}

              {swapSuccess && (
                <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
                  <Check className="w-4 h-4 text-emerald-400" />
                  <span>{swapSuccess}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Group A
                  </label>
                  <select
                    value={swapGroup1Id}
                    onChange={(e) => setSwapGroup1Id(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
                  >
                    {curriculumGroupsList.map((g) => (
                      <option key={g.batchGroupId} value={g.batchGroupId}>
                        {g.batchGroupName} ({currentSelections(g.batchGroupId).length} subjects)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Group B
                  </label>
                  <select
                    value={swapGroup2Id}
                    onChange={(e) => setSwapGroup2Id(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
                  >
                    {curriculumGroupsList.map((g) => (
                      <option key={g.batchGroupId} value={g.batchGroupId}>
                        {g.batchGroupName} ({currentSelections(g.batchGroupId).length} subjects)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsSwapModalOpen(false)}
                  className="px-4 py-2 text-xs text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmSwap}
                  disabled={isSwapping}
                  className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl shadow-md transition disabled:opacity-50 cursor-pointer"
                >
                  {isSwapping ? 'Swapping...' : 'Execute Swap'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create Batch Group Modal */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl relative">
            <button
              onClick={() => setIsCreateModalOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <h2 className="text-lg font-bold text-white mb-1 flex items-center gap-2">
              <Boxes className="w-5 h-5 text-indigo-400" />
              <span>Add Branch Subgroup</span>
            </h2>
            <p className="text-xs text-slate-400 mb-4">
              Create a subgroup for a branch (e.g. Group 1, Group 2 for CSE).
            </p>

            {errorMsg && (
              <div className="p-3 mb-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Branch <span className="text-rose-400">*</span>
                </label>
                <select
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Group Name <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. Group 1, DSTL Group, Track A"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                  required
                />
              </div>

              {/* Core subjects inclusion option */}
              <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prePopulateCoreSubjects}
                    onChange={(e) => setPrePopulateCoreSubjects(e.target.checked)}
                    className="mt-0.5 rounded text-indigo-600 focus:ring-indigo-500 bg-slate-900 border-slate-700"
                  />
                  <div>
                    <span className="text-xs font-semibold text-slate-200">
                      Include all active subjects ({activeSubjects.length} subjects)
                    </span>
                    <p className="text-[11px] text-slate-400">
                      Standard core subjects stay in both batch groups by default.
                    </p>
                  </div>
                </label>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="px-4 py-2 text-xs text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl shadow-md transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Create Batch Group</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editingGroup && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl relative">
            <button
              onClick={() => setEditingGroup(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <h2 className="text-lg font-bold text-white mb-1 flex items-center gap-2">
              <Boxes className="w-5 h-5 text-indigo-400" />
              <span>Edit Batch Group</span>
            </h2>

            {errorMsg && (
              <div className="p-3 mb-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleUpdate} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Branch
                </label>
                <select
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Group Name <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingGroup(null)}
                  className="px-4 py-2 text-xs text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={updating}
                  className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl shadow-md transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {updating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save Changes</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation Dialog for Status Toggle */}
      {confirmToggleGroup && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl relative">
            <h3 className="text-lg font-bold text-white mb-2">
              {confirmToggleGroup.status === BatchGroupStatus.ACTIVE
                ? 'Deactivate Batch Group?'
                : 'Reactivate Batch Group?'}
            </h3>
            <p className="text-sm text-slate-300 mb-4">
              {confirmToggleGroup.status === BatchGroupStatus.ACTIVE ? (
                <>
                  Are you sure you want to deactivate{' '}
                  <span className="font-semibold text-white">{confirmToggleGroup.name}</span>?
                  Batches currently linked to this group will remain active, but new batches cannot
                  be assigned to it.
                </>
              ) : (
                <>
                  Reactivating{' '}
                  <span className="font-semibold text-white">{confirmToggleGroup.name}</span> will
                  make it available for new batches again.
                </>
              )}
            </p>

            {toggleError && (
              <div className="p-3 mb-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{toggleError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmToggleGroup(null)}
                className="px-4 py-2 rounded-xl text-sm font-medium text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmStatusToggle}
                disabled={settingStatus}
                className={`px-4 py-2 rounded-xl text-sm font-medium text-white transition flex items-center gap-2 cursor-pointer ${
                  confirmToggleGroup.status === BatchGroupStatus.ACTIVE
                    ? 'bg-rose-600 hover:bg-rose-500'
                    : 'bg-emerald-600 hover:bg-emerald-500'
                }`}
              >
                {settingStatus && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {confirmToggleGroup.status === BatchGroupStatus.ACTIVE
                    ? 'Confirm Deactivation'
                    : 'Confirm Reactivation'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
