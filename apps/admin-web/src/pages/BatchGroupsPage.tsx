import React, { useState } from 'react';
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
  useCopyBellScheduleMutation,
} from '../api/apiSlice';
import { BatchGroupStatus, type BatchGroupResponse } from '@xconnect/contracts';

export const BatchGroupsPage: React.FC = () => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<BatchGroupResponse | null>(null);

  // Form states
  const [name, setName] = useState('');
  const [copyFromGroupId, setCopyFromGroupId] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Confirmation dialog for status toggle
  const [confirmToggleGroup, setConfirmToggleGroup] = useState<BatchGroupResponse | null>(null);
  const [toggleError, setToggleError] = useState<string | null>(null);

  const { data, isLoading } = useGetBatchGroupsQuery({
    search: search || undefined,
    status: (statusFilter as BatchGroupStatus) || undefined,
  });

  const [createBatchGroup, { isLoading: creating }] = useCreateBatchGroupMutation();
  const [updateBatchGroup, { isLoading: updating }] = useUpdateBatchGroupMutation();
  const [setBatchGroupStatus, { isLoading: settingStatus }] = useSetBatchGroupStatusMutation();
  const [copyBellSchedule] = useCopyBellScheduleMutation();

  const handleOpenCreate = () => {
    setName('');
    setCopyFromGroupId('');
    setErrorMsg(null);
    setIsCreateModalOpen(true);
  };

  const handleOpenEdit = (group: BatchGroupResponse) => {
    setEditingGroup(group);
    setName(group.name);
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
      }).unwrap();

      if (copyFromGroupId) {
        try {
          await copyBellSchedule({
            sourceGroupId: copyFromGroupId,
            targetGroupId: created.id,
          }).unwrap();
        } catch (copyErr: any) {
          console.warn('Created group but failed to copy bell schedule:', copyErr);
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
        err?.data?.message ||
          err?.data?.code ||
          'Failed to update batch group status. Active batches may belong to this group.',
      );
    }
  };

  const activeGroups = data?.items?.filter((g) => g.status === BatchGroupStatus.ACTIVE) || [];

  return (
    <div className="space-y-6 max-w-7xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2.5">
            <Boxes className="w-6 h-6 text-indigo-400" />
            <span>Batch Groups</span>
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Dynamic bell schedule groupings (e.g. Group 1, Group 2, Morning, Evening). Batches are assigned to a group to inherit its bell schedule.
          </p>
        </div>
        <button
          onClick={handleOpenCreate}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium transition shadow-lg shadow-indigo-600/25 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Batch Group</span>
        </button>
      </div>

      {/* Filters */}
      <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800/80 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search batch groups by name..."
            className="w-full pl-9 pr-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
        >
          <option value="">All Statuses</option>
          <option value={BatchGroupStatus.ACTIVE}>Active Only</option>
          <option value={BatchGroupStatus.INACTIVE}>Inactive Only</option>
        </select>
      </div>

      {/* Table */}
      <div className="rounded-2xl bg-slate-900/60 border border-slate-800/80 overflow-hidden">
        {isLoading ? (
          <div className="py-16 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
            <span>Loading batch groups...</span>
          </div>
        ) : data?.items?.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-300">
              <thead className="text-xs uppercase bg-slate-950/60 text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-6 py-3.5 font-semibold">Group Name</th>
                  <th className="px-6 py-3.5 font-semibold">Active Batches</th>
                  <th className="px-6 py-3.5 font-semibold">Status</th>
                  <th className="px-6 py-3.5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {data.items.map((group) => (
                  <tr key={group.id} className="hover:bg-slate-800/30 transition">
                    <td className="px-6 py-4 font-semibold text-slate-100 flex items-center gap-2.5">
                      <Boxes className="w-4 h-4 text-indigo-400 shrink-0" />
                      <span>{group.name}</span>
                    </td>
                    <td className="px-6 py-4 text-slate-300">
                      <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-xs text-slate-200">
                        {group.activeBatchesCount ?? 0}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <button
                        onClick={() => {
                          setToggleError(null);
                          setConfirmToggleGroup(group);
                        }}
                        title="Click to toggle status"
                        className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full font-medium transition cursor-pointer ${
                          group.status === BatchGroupStatus.ACTIVE
                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20'
                            : 'bg-slate-800 text-slate-400 border border-slate-700 hover:bg-slate-750'
                        }`}
                      >
                        {group.status === BatchGroupStatus.ACTIVE ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5" />
                        )}
                        <span>{group.status}</span>
                      </button>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => handleOpenEdit(group)}
                          className="p-1.5 text-slate-400 hover:text-indigo-400 hover:bg-slate-800 rounded-lg transition"
                          title="Rename Batch Group"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-16 text-center text-slate-500 text-sm">
            No batch groups found. Click "Add Batch Group" to create one.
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
              <span>Add Batch Group</span>
            </h2>
            <p className="text-xs text-slate-400 mb-4">
              Create a new managed batch group for timetable & bell schedule organization.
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
                  Group Name <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Group 3, Evening Shift"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Copy Bell Schedule from (Optional)
                </label>
                <select
                  value={copyFromGroupId}
                  onChange={(e) => setCopyFromGroupId(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                >
                  <option value="">Start with empty schedule</option>
                  {activeGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 mt-1">
                  If selected, periods from this group's bell schedule will be duplicated into the new group.
                </p>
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
                  <span>Create Group</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit / Rename Modal */}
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
              <span>Rename Batch Group</span>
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
