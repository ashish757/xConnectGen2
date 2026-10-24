import React, { useState, useMemo, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarDays,
  Plus,
  Search,
  Filter,
  GraduationCap,
  AlertTriangle,
  Loader2,
  ArrowRight,
} from 'lucide-react';
import {
  useGetBatchesQuery,
  useGetBranchesQuery,
  useGetClustersQuery,
  useGetBatchGroupsQuery,
  useGetTimetablesQuery,
  useCreateTimetableMutation,
  useGetInvalidSlotsReportQuery,
} from '../api/apiSlice';
import { TimetableWeeklyGrid } from '../components/timetable/TimetableWeeklyGrid';
import { TimetableStatus } from '@xconnect/contracts';

export const TimetablesPage: React.FC = () => {
  // Batch Picker Filters
  const [yearFilter, setYearFilter] = useState<string>('');
  const [branchFilter, setBranchFilter] = useState<string>('');
  const [clusterFilter, setClusterFilter] = useState<string>('');
  const [groupFilter, setGroupFilter] = useState<string>('');
  const [searchCode, setSearchCode] = useState<string>('');

  // Selected batch ID
  const [selectedBatchId, setSelectedBatchId] = useState<string>('');

  // Selected timetable ID (if multiple for the same batch)
  const [selectedTimetableId, setSelectedTimetableId] = useState<string>('');

  // View mode: 'batch-grid' (default unified timetable tab) or 'all-timetables'
  const [viewMode, setViewMode] = useState<'batch-grid' | 'all-timetables'>('batch-grid');

  // New timetable modal
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [newTimetableName, setNewTimetableName] = useState('');
  const [newEffectiveFrom, setNewEffectiveFrom] = useState(
    new Date().toISOString().split('T')[0],
  );
  const [newEffectiveTo, setNewEffectiveTo] = useState('');
  const [newLunchAfterPeriod, setNewLunchAfterPeriod] = useState<number>(4);
  const [createError, setCreateError] = useState<string | null>(null);

  // Queries
  const { data: batchesData, isLoading: isLoadingBatches } = useGetBatchesQuery({ pageSize: 100 });
  const { data: branchesData } = useGetBranchesQuery({ pageSize: 100 });
  const { data: clustersData } = useGetClustersQuery({ pageSize: 100 });
  const { data: batchGroupsData } = useGetBatchGroupsQuery({ pageSize: 100 });
  const { data: invalidReport } = useGetInvalidSlotsReportQuery();

  // Batches for picker
  const allBatches = batchesData?.items || [];
  const branches = branchesData?.items || [];
  const clusters = clustersData?.items || [];
  const batchGroups = batchGroupsData?.items || [];

  // Filter batches according to picker criteria
  const filteredBatches = useMemo(() => {
    return allBatches.filter((b) => {
      if (yearFilter && b.year !== Number(yearFilter)) return false;
      if (branchFilter && b.branchId !== branchFilter) return false;
      if (clusterFilter && b.clusterId !== clusterFilter) return false;
      if (groupFilter && b.batchGroupId !== groupFilter) return false;
      if (searchCode && !b.code.toLowerCase().includes(searchCode.toLowerCase())) return false;
      return true;
    });
  }, [allBatches, yearFilter, branchFilter, clusterFilter, groupFilter, searchCode]);

  // Auto-select first batch if none selected
  useEffect(() => {
    if (!selectedBatchId && filteredBatches.length > 0) {
      setSelectedBatchId(filteredBatches[0].id);
    }
  }, [filteredBatches, selectedBatchId]);

  const selectedBatch = useMemo(() => {
    return allBatches.find((b) => b.id === selectedBatchId);
  }, [allBatches, selectedBatchId]);

  // Fetch timetables for selected batch
  const {
    data: batchTimetablesData,
    isLoading: isLoadingBatchTimetables,
    refetch: refetchBatchTimetables,
  } = useGetTimetablesQuery(
    selectedBatchId ? { batchId: selectedBatchId, pageSize: 20 } : undefined,
    { skip: !selectedBatchId },
  );

  const batchTimetables = batchTimetablesData?.items || [];

  // Active timetable takes priority, then Draft, then first
  const activeOrLatestTimetable = useMemo(() => {
    if (batchTimetables.length === 0) return null;
    if (selectedTimetableId) {
      const found = batchTimetables.find((t) => t.id === selectedTimetableId);
      if (found) return found;
    }
    const active = batchTimetables.find((t) => t.status === TimetableStatus.ACTIVE);
    if (active) return active;
    const draft = batchTimetables.find((t) => t.status === TimetableStatus.DRAFT);
    if (draft) return draft;
    return batchTimetables[0];
  }, [batchTimetables, selectedTimetableId]);

  // Check if branch of selected batch has any subgroups created
  const selectedBatchBranchSubgroups = useMemo(() => {
    if (!selectedBatch?.branchId) return [];
    return batchGroups.filter((g) => g.branchId === selectedBatch.branchId);
  }, [selectedBatch?.branchId, batchGroups]);

  const [createTimetableMutation, { isLoading: isCreating }] = useCreateTimetableMutation();

  const handleOpenCreateModal = () => {
    if (!selectedBatch) return;
    setNewTimetableName(`${selectedBatch.code} Weekly Schedule`);
    setNewEffectiveFrom(new Date().toISOString().split('T')[0]);
    setNewEffectiveTo('');
    setNewLunchAfterPeriod(4);
    setCreateError(null);
    setIsCreateModalOpen(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBatch) return;
    setCreateError(null);

    try {
      const created = await createTimetableMutation({
        batchId: selectedBatch.id,
        name: newTimetableName.trim(),
        effectiveFrom: newEffectiveFrom,
        effectiveTo: newEffectiveTo || null,
        lunchAfterPeriod: newLunchAfterPeriod,
      }).unwrap();

      setIsCreateModalOpen(false);
      refetchBatchTimetables();
      setSelectedTimetableId(created.id);
    } catch (err: any) {
      setCreateError(err?.data?.message || err?.message || 'Failed to create timetable.');
    }
  };

  return (
    <div className="space-y-6 max-w-[1500px]">
      {/* Top Banner: Invalid Slots Notice (D3 / D4 requirement) */}
      {invalidReport && invalidReport.count > 0 && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-950/20 p-4 text-amber-200">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
              <div>
                <p className="font-semibold text-amber-100 text-sm">
                  {invalidReport.count} timetable slot{invalidReport.count > 1 ? 's have' : ' has'} subjects outside their batch&apos;s assigned group
                </p>
                <p className="text-xs text-amber-300/80 mt-0.5">
                  Slot subjects must belong to their batch&apos;s group list. You can review and update group lists on the Group Subjects page.
                </p>
              </div>
            </div>
            <Link
              to="/batch-groups?tab=curriculum"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/30 transition shrink-0"
            >
              <span>Manage Group Subjects</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      )}

      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2.5">
            <CalendarDays className="w-7 h-7 text-indigo-400" />
            <span>Timetable Workspace</span>
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Pick a batch to inspect and edit its weekly grid, period timings, and per-timetable lunch break.
          </p>
        </div>

        {/* View mode toggle */}
        <div className="flex items-center gap-2 bg-slate-900/80 p-1 rounded-xl border border-slate-800">
          <button
            type="button"
            onClick={() => setViewMode('batch-grid')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              viewMode === 'batch-grid'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Weekly Grid
          </button>
          <button
            type="button"
            onClick={() => setViewMode('all-timetables')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              viewMode === 'all-timetables'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            All Timetables
          </button>
        </div>
      </div>

      {viewMode === 'batch-grid' ? (
        <>
          {/* 1. Batch Picker Filters (Year, Branch, Cluster, Batch Group, Search by Batch Code) */}
          <div className="bg-slate-900/60 p-4 rounded-2xl border border-slate-800/80 shadow-md space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-400">
              <Filter className="w-4 h-4 text-indigo-400" />
              <span>Batch Picker</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
              {/* Year Filter */}
              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">Year</label>
                <select
                  value={yearFilter}
                  onChange={(e) => setYearFilter(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
                >
                  <option value="">All Years</option>
                  <option value="1">Year 1</option>
                  <option value="2">Year 2</option>
                  <option value="3">Year 3</option>
                  <option value="4">Year 4</option>
                </select>
              </div>

              {/* Branch Filter */}
              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">Branch</label>
                <select
                  value={branchFilter}
                  onChange={(e) => setBranchFilter(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
                >
                  <option value="">All Branches</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} - {b.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Cluster Filter */}
              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">Cluster</label>
                <select
                  value={clusterFilter}
                  onChange={(e) => setClusterFilter(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
                >
                  <option value="">All Clusters</option>
                  {clusters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Batch Group Filter */}
              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">Batch Group</label>
                <select
                  value={groupFilter}
                  onChange={(e) => setGroupFilter(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
                >
                  <option value="">All Groups</option>
                  {batchGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Search by Batch Code */}
              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">Search Code</label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    placeholder="e.g. CSE11"
                    value={searchCode}
                    onChange={(e) => setSearchCode(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-8 pr-2.5 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>
            </div>

            {/* Matching Batches Horizontal Scrollable Selector */}
            <div className="pt-2 border-t border-slate-800/60">
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {isLoadingBatches ? (
                  <span className="text-xs text-slate-500">Loading batches...</span>
                ) : filteredBatches.length === 0 ? (
                  <span className="text-xs text-slate-500">No batches match current filters</span>
                ) : (
                  filteredBatches.map((b) => {
                    const isSelected = b.id === selectedBatchId;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          setSelectedBatchId(b.id);
                          setSelectedTimetableId('');
                        }}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 transition flex items-center gap-1.5 cursor-pointer ${
                          isSelected
                            ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                            : 'bg-slate-950/70 text-slate-300 hover:bg-slate-800/80 border border-slate-800/80'
                        }`}
                      >
                        <GraduationCap className="w-3.5 h-3.5" />
                        <span>{b.code}</span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* 2. Batch Schedule View */}
          {selectedBatch ? (
            <div className="space-y-4">
              {/* If multiple timetables exist for this batch, render tabs */}
              {batchTimetables.length > 1 && (
                <div className="flex items-center justify-between bg-slate-900/50 p-2.5 rounded-xl border border-slate-800">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-400 font-medium">Timetables:</span>
                    <div className="flex items-center gap-1.5">
                      {batchTimetables.map((tt) => {
                        const isCurrent = activeOrLatestTimetable?.id === tt.id;
                        return (
                          <button
                            key={tt.id}
                            type="button"
                            onClick={() => setSelectedTimetableId(tt.id)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-medium transition ${
                              isCurrent
                                ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-500/30 font-semibold'
                                : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            <span>{tt.name}</span>
                            <span className="ml-1 text-[10px] uppercase font-bold text-slate-500">
                              ({tt.status})
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleOpenCreateModal}
                    className="flex items-center gap-1 text-xs text-indigo-400 hover:text-indigo-300 font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>New Timetable</span>
                  </button>
                </div>
              )}

              {/* Renders Weekly Grid or Empty State */}
              {isLoadingBatchTimetables ? (
                <div className="p-16 flex items-center justify-center gap-3 text-slate-400 bg-slate-900/40 rounded-2xl border border-slate-800/80">
                  <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
                  <span className="text-sm">Loading timetable grid for {selectedBatch.code}...</span>
                </div>
              ) : activeOrLatestTimetable ? (
                <TimetableWeeklyGrid
                  timetable={activeOrLatestTimetable}
                  onRefresh={() => {
                    refetchBatchTimetables();
                    setSelectedTimetableId('');
                  }}
                  branchHasSubgroups={selectedBatchBranchSubgroups.length > 0}
                />
              ) : (
                <div className="text-center p-16 bg-slate-900/40 rounded-2xl border border-slate-800/80 space-y-4">
                  <CalendarDays className="w-12 h-12 text-slate-600 mx-auto" />
                  <div>
                    <h3 className="text-base font-semibold text-slate-200">
                      No timetable found for batch {selectedBatch.code}
                    </h3>
                    <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                      Create a weekly schedule for this batch to start defining lecture slots and period assignments.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleOpenCreateModal}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-md transition"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Create Timetable for {selectedBatch.code}</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="text-center p-16 bg-slate-900/40 rounded-2xl border border-slate-800/80">
              <p className="text-sm text-slate-400">Select a batch from the picker above to view its timetable.</p>
            </div>
          )}
        </>
      ) : (
        /* All Timetables / Needing Review View */
        <div className="space-y-4">
          <div className="bg-slate-900/60 p-4 rounded-2xl border border-slate-800/80">
            <h3 className="text-sm font-semibold text-slate-200 mb-3">All Timetable Schedules</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950/80 uppercase font-semibold text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-2.5 px-3">Batch</th>
                    <th className="py-2.5 px-3">Schedule Name</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Lunch After</th>
                    <th className="py-2.5 px-3">Effective</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/50">
                  {(allBatches || []).flatMap((b) => {
                    return (
                      <tr key={b.id} className="hover:bg-slate-800/30">
                        <td className="py-2.5 px-3 font-semibold text-slate-100">{b.code}</td>
                        <td className="py-2.5 px-3 text-slate-400">—</td>
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-400">
                            {b.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-400">—</td>
                        <td className="py-2.5 px-3 text-slate-400">—</td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedBatchId(b.id);
                              setViewMode('batch-grid');
                            }}
                            className="text-xs text-indigo-400 hover:text-indigo-300 font-semibold"
                          >
                            Open Grid
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Create Timetable Modal */}
      {isCreateModalOpen && selectedBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <h3 className="font-bold text-base text-white flex items-center gap-2">
              <CalendarDays className="w-5 h-5 text-indigo-400" />
              <span>Create Timetable • {selectedBatch.code}</span>
            </h3>

            {createError && (
              <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/30 text-rose-300 text-xs">
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Schedule Name <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  value={newTimetableName}
                  onChange={(e) => setNewTimetableName(e.target.value)}
                  required
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Lunch Break Placement
                </label>
                <select
                  value={newLunchAfterPeriod}
                  onChange={(e) => setNewLunchAfterPeriod(Number(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
                >
                  <option value={4}>Lunch after Period 4 (Standard)</option>
                  <option value={5}>Lunch after Period 5 (Shift 2)</option>
                  <option value={3}>Lunch after Period 3</option>
                  <option value={6}>Lunch after Period 6</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Effective From <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="date"
                    value={newEffectiveFrom}
                    onChange={(e) => setNewEffectiveFrom(e.target.value)}
                    required
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Effective To (Optional)
                  </label>
                  <input
                    type="date"
                    value={newEffectiveTo}
                    onChange={(e) => setNewEffectiveTo(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="px-4 py-2 rounded-xl text-sm font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition flex items-center gap-2 disabled:opacity-50"
                >
                  {isCreating && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Create Schedule</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
