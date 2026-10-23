import React, { useState, useMemo } from 'react';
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
} from 'lucide-react';
import {
  useGetBatchGroupsQuery,
  useCreateBatchGroupMutation,
  useUpdateBatchGroupMutation,
  useSetBatchGroupStatusMutation,
  useGetBranchesQuery,
  useGetGroupSubjectsQuery,
} from '../api/apiSlice';
import { BatchGroupStatus, type BatchGroupResponse } from '@xconnect/contracts';

export const BatchGroupsPage: React.FC = () => {
  const [search, setSearch] = useState('');
  const [branchFilter, setBranchFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<BatchGroupResponse | null>(null);

  // Form states
  const [name, setName] = useState('');
  const [branchId, setBranchId] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Confirmation dialog for status toggle
  const [confirmToggleGroup, setConfirmToggleGroup] = useState<BatchGroupResponse | null>(null);
  const [toggleError, setToggleError] = useState<string | null>(null);

  const { data: branchesData } = useGetBranchesQuery({ pageSize: 100 });
  const { data: groupSubjectsViews } = useGetGroupSubjectsQuery();
  const { data, isLoading } = useGetBatchGroupsQuery({
    search: search || undefined,
    branchId: branchFilter || undefined,
    status: (statusFilter as BatchGroupStatus) || undefined,
  });

  const [createBatchGroup, { isLoading: creating }] = useCreateBatchGroupMutation();
  const [updateBatchGroup, { isLoading: updating }] = useUpdateBatchGroupMutation();
  const [setBatchGroupStatus, { isLoading: settingStatus }] = useSetBatchGroupStatusMutation();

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

  const branches = branchesData?.items || [];

  const handleOpenCreate = () => {
    setName('');
    setBranchId(branches[0]?.id || '');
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
      await createBatchGroup({
        name: name.trim(),
        branchId: branchId || undefined,
      }).unwrap();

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

  const groups = data?.items || [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2.5">
            <Boxes className="w-7 h-7 text-indigo-400" />
            <span>Branch Subgroups</span>
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Create optional subgroups within branches (e.g. Group 1, Group 2 for CSE). Branches without subgroups remain unsegregated.
          </p>
        </div>

        <button
          onClick={handleOpenCreate}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition shadow-lg shadow-indigo-600/25 shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add Batch Group</span>
        </button>
      </div>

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
                            <span className="font-semibold text-slate-200">{group.branch.code}</span>
                            <span className="text-xs text-slate-400">({group.branch.name})</span>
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
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-indigo-950/40 text-indigo-300 border border-indigo-500/30">
                          {subjectCount}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => handleOpenEdit(group)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
                            title="Edit group"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => {
                              setConfirmToggleGroup(group);
                              setToggleError(null);
                            }}
                            className={`px-2.5 py-1 rounded-lg text-xs font-medium transition ${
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

      {/* Create Modal */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl relative">
            <button
              onClick={() => setIsCreateModalOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
            <h2 className="text-lg font-bold text-white mb-1 flex items-center gap-2">
              <Boxes className="w-5 h-5 text-indigo-400" />
              <span>Add Branch Subgroup</span>
            </h2>
            <p className="text-xs text-slate-400 mb-4">
              Create a subgroup for a branch (e.g. Group 1 for CSE). Batches in this branch will then be able to select this subgroup.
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
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                  required
                >
                  <option value="">Select Branch...</option>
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
                  placeholder="e.g. Group 1, Group 2"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-sm font-medium text-slate-400 hover:text-white hover:bg-slate-800 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-medium transition shadow-lg shadow-indigo-600/25 flex items-center gap-2"
                >
                  {creating && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Create Subgroup</span>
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
              className="absolute top-4 right-4 text-slate-400 hover:text-white"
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
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                >
                  <option value="">None / Unassigned</option>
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
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingGroup(null)}
                  className="px-4 py-2 rounded-xl text-sm font-medium text-slate-400 hover:text-white hover:bg-slate-800 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={updating}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-medium transition shadow-lg shadow-indigo-600/25 flex items-center gap-2"
                >
                  {updating && <Loader2 className="w-4 h-4 animate-spin" />}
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
                  This group will no longer be available for assigning to new batches.
                </>
              ) : (
                <>
                  Reactivating{' '}
                  <span className="font-semibold text-white">{confirmToggleGroup.name}</span> will
                  make it available again for batch assignments.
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
                className="px-4 py-2 rounded-xl text-sm font-medium text-slate-400 hover:text-white hover:bg-slate-800 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmStatusToggle}
                disabled={settingStatus}
                className={`px-4 py-2 rounded-xl text-sm font-medium text-white transition flex items-center gap-2 ${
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
