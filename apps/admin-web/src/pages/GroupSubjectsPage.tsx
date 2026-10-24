import React, { useState, useMemo } from 'react';
import {
  Boxes,
  Search,
  ArrowLeftRight,
  Check,
  AlertTriangle,
  Loader2,
  X,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  useGetGroupSubjectsQuery,
  useGetSubjectsQuery,
  useGetBatchGroupsQuery,
  useSetGroupSubjectsMutation,
  useSwapGroupSubjectsMutation,
  useGetInvalidSlotsReportQuery,
} from '../api/apiSlice';

export const GroupSubjectsPage: React.FC = () => {
  const { data: groupSubjectsViews, isLoading: isLoadingGroupSubjects, refetch: refetchGroupSubjects } =
    useGetGroupSubjectsQuery();
  const { data: batchGroupsData } = useGetBatchGroupsQuery({ pageSize: 100 });
  const { data: subjectsData, isLoading: isLoadingSubjects } = useGetSubjectsQuery({
    active: true,
    pageSize: 200,
  });
  const { data: invalidReport, refetch: refetchInvalidReport } = useGetInvalidSlotsReportQuery();

  const [setGroupSubjects, { isLoading: isSaving }] = useSetGroupSubjectsMutation();
  const [swapGroupSubjects, { isLoading: isSwapping }] = useSwapGroupSubjectsMutation();

  // Search filter across groups
  const [searchQuery, setSearchQuery] = useState('');

  // Selected subjects state per group card: Record<batchGroupId, string[] (subjectIds)>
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

  // Map batchGroupId to branch info from batchGroupsData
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

  // Initialise local selections when groupSubjectsViews loads, merging all known batch groups
  const groupsList = useMemo(() => {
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

  const activeSubjects = useMemo(() => {
    return subjectsData?.items || [];
  }, [subjectsData?.items]);

  // Ensure every group has an initial selection array
  const currentSelections = (groupId: string): string[] => {
    if (groupSelections[groupId] !== undefined) {
      return groupSelections[groupId];
    }
    const view = groupsList.find((g) => g.batchGroupId === groupId);
    return view ? view.subjects.map((s) => s.subjectId) : [];
  };

  const handleToggleSubject = (groupId: string, subjectId: string) => {
    const existing = currentSelections(groupId);
    const updated = existing.includes(subjectId)
      ? existing.filter((id) => id !== subjectId)
      : [...existing, subjectId];
    setGroupSelections((prev) => ({ ...prev, [groupId]: updated }));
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

  const handleOpenSwap = () => {
    if (groupsList.length >= 2) {
      setSwapGroup1Id(groupsList[0].batchGroupId);
      setSwapGroup2Id(groupsList[1].batchGroupId);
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
      setSwapSuccess(`Successfully swapped subjects between the two groups.`);
      // Clear local selection cache so fresh lists render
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

  // Filter groups by query
  const filteredGroups = useMemo(() => {
    if (!searchQuery.trim()) return groupsList;
    const q = searchQuery.toLowerCase();
    return groupsList.filter((g) => {
      const branch = groupBranchMap.get(g.batchGroupId);
      return (
        g.batchGroupName.toLowerCase().includes(q) ||
        branch?.branchName?.toLowerCase().includes(q) ||
        branch?.branchCode?.toLowerCase().includes(q)
      );
    });
  }, [groupsList, searchQuery, groupBranchMap]);

  // Preview data for swap modal
  const swapGroup1View = groupsList.find((g) => g.batchGroupId === swapGroup1Id);
  const swapGroup2View = groupsList.find((g) => g.batchGroupId === swapGroup2Id);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2.5">
            <Boxes className="w-7 h-7 text-indigo-400" />
            <span>Group Subject Lists</span>
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Curate subject offerings for each batch group. Timetable slots for segregated batches are strictly restricted to their group&apos;s subject list.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleOpenSwap}
            disabled={groupsList.length < 2}
            className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-indigo-600/20 text-indigo-300 border border-indigo-500/30 hover:bg-indigo-600/30 disabled:opacity-50 disabled:cursor-not-allowed transition"
          >
            <ArrowLeftRight className="w-4 h-4" />
            <span>Swap Group Subjects</span>
          </button>
        </div>
      </div>

      {/* Invalid Slots Banner (Task D3 & D4) */}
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
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/30 transition shrink-0"
            >
              <span>{isInvalidReportExpanded ? 'Hide Details' : 'View Details'}</span>
              {isInvalidReportExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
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
                      <td className="py-1.5 px-2 font-medium text-amber-100">{slot.timetableName}</td>
                      <td className="py-1.5 px-2">{slot.batchCode}</td>
                      <td className="py-1.5 px-2">{slot.batchGroupName || 'None'}</td>
                      <td className="py-1.5 px-2">Day {slot.dayOfWeek}, P{slot.periodNumber}</td>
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

      {/* Filter Toolbar */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            placeholder="Search group name or branch..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-slate-900/60 border border-slate-800 rounded-xl pl-9 pr-4 py-2 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
          />
        </div>
      </div>

      {/* Loading or Group Cards Grid */}
      {isLoadingGroupSubjects || isLoadingSubjects ? (
        <div className="flex items-center justify-center p-12 text-slate-400">
          <Loader2 className="w-8 h-8 animate-spin text-indigo-500" />
          <span className="ml-3 text-sm">Loading group subject lists...</span>
        </div>
      ) : filteredGroups.length === 0 ? (
        <div className="text-center p-12 bg-slate-900/40 rounded-2xl border border-slate-800/80">
          <Boxes className="w-12 h-12 text-slate-600 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-slate-300">No batch groups found</h3>
          <p className="text-sm text-slate-500 mt-1">
            Create batch groups under your college branches first to curate their subject lists.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {filteredGroups.map((group) => {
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
                className="bg-slate-900/60 rounded-2xl border border-slate-800/80 overflow-hidden flex flex-col"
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

                {/* Search within card */}
                <div className="p-3 border-b border-slate-800/50">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                    <input
                      type="text"
                      placeholder="Filter subjects..."
                      value={cardSearch[group.batchGroupId] || ''}
                      onChange={(e) =>
                        setCardSearch((prev) => ({
                          ...prev,
                          [group.batchGroupId]: e.target.value,
                        }))
                      }
                      className="w-full bg-slate-950/60 border border-slate-800/80 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                {/* Subjects Multi-select List */}
                <div className="p-3 flex-1 overflow-y-auto max-h-72 space-y-1 divide-y divide-slate-800/30">
                  {filteredSubjects.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-4">No matching active subjects</p>
                  ) : (
                    filteredSubjects.map((sub) => {
                      const isSelected = selectedIds.includes(sub.id);
                      return (
                        <label
                          key={sub.id}
                          className={`flex items-center gap-3 px-2 py-1.5 rounded-lg cursor-pointer text-xs transition ${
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
                            <span className="font-semibold text-slate-200 shrink-0">{sub.code}</span>
                            <span className="text-slate-400 truncate">{sub.name}</span>
                            {sub.type === 'LAB' && (
                              <span className="px-1.5 py-0.2 rounded text-[9px] font-bold uppercase bg-purple-500/20 text-purple-300 border border-purple-500/30 shrink-0">
                                LAB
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
                    disabled={isSaving}
                    className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition shadow-sm disabled:opacity-50"
                  >
                    Save Subjects
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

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
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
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
                  <Check className="w-4 h-4" />
                  <span>{swapSuccess}</span>
                </div>
              )}

              {/* Selectors */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    First Group
                  </label>
                  <select
                    value={swapGroup1Id}
                    onChange={(e) => setSwapGroup1Id(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
                  >
                    {groupsList.map((g) => (
                      <option key={g.batchGroupId} value={g.batchGroupId}>
                        {g.batchGroupName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Second Group
                  </label>
                  <select
                    value={swapGroup2Id}
                    onChange={(e) => setSwapGroup2Id(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
                  >
                    {groupsList.map((g) => (
                      <option key={g.batchGroupId} value={g.batchGroupId}>
                        {g.batchGroupName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Real-time Swap Preview */}
              {swapGroup1View && swapGroup2View && swapGroup1Id !== swapGroup2Id && (
                <div className="rounded-xl border border-slate-800/80 bg-slate-950/50 p-4 space-y-4">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Preview After Swap
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Left: Group 1 receives Group 2's subjects */}
                    <div className="p-3 rounded-lg bg-slate-900/60 border border-slate-800">
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-semibold text-xs text-indigo-300">
                          {swapGroup1View.batchGroupName}
                        </span>
                        <span className="text-[10px] text-slate-400 font-medium">
                          Will have {swapGroup2View.subjects.length} subject(s)
                        </span>
                      </div>
                      <div className="max-h-36 overflow-y-auto space-y-1">
                        {swapGroup2View.subjects.length === 0 ? (
                          <span className="text-[11px] text-slate-500 italic">No subjects</span>
                        ) : (
                          swapGroup2View.subjects.map((s) => (
                            <div key={s.id} className="text-xs text-slate-300">
                              <span className="font-semibold text-slate-200 mr-1">{s.subjectCode}</span>
                              <span className="text-slate-400">{s.subjectName}</span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    {/* Right: Group 2 receives Group 1's subjects */}
                    <div className="p-3 rounded-lg bg-slate-900/60 border border-slate-800">
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-semibold text-xs text-cyan-300">
                          {swapGroup2View.batchGroupName}
                        </span>
                        <span className="text-[10px] text-slate-400 font-medium">
                          Will have {swapGroup1View.subjects.length} subject(s)
                        </span>
                      </div>
                      <div className="max-h-36 overflow-y-auto space-y-1">
                        {swapGroup1View.subjects.length === 0 ? (
                          <span className="text-[11px] text-slate-500 italic">No subjects</span>
                        ) : (
                          swapGroup1View.subjects.map((s) => (
                            <div key={s.id} className="text-xs text-slate-300">
                              <span className="font-semibold text-slate-200 mr-1">{s.subjectCode}</span>
                              <span className="text-slate-400">{s.subjectName}</span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="p-5 border-t border-slate-800 bg-slate-900/60 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setIsSwapModalOpen(false)}
                className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-300 hover:text-white hover:bg-slate-800 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmSwap}
                disabled={isSwapping || swapGroup1Id === swapGroup2Id}
                className="px-4 py-2 rounded-xl text-sm font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition disabled:opacity-50 flex items-center gap-2"
              >
                {isSwapping && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Confirm Swap</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
