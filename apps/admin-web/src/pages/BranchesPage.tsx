import React, { useState } from 'react';
import {
  GitBranch,
  Plus,
  Search,
  Edit2,
  Eye,
  Loader2,
  AlertCircle,
  X,
  Building2,
  CheckCircle2,
  XCircle,
  GraduationCap,
} from 'lucide-react';
import {
  useGetBranchesQuery,
  useGetDepartmentsQuery,
  useCreateBranchMutation,
  useUpdateBranchMutation,
  useSetBranchStatusMutation,
  useGetBatchesQuery,
} from '../api/apiSlice';
import { BranchStatus, type BranchResponse } from '@xconnect/contracts';

export const BranchesPage: React.FC = () => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [detailBranch, setDetailBranch] = useState<BranchResponse | null>(null);
  const [editingBranch, setEditingBranch] = useState<BranchResponse | null>(null);

  // Form states
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [homeDepartmentId, setHomeDepartmentId] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Confirmation dialog for status toggle
  const [confirmToggleBranch, setConfirmToggleBranch] = useState<BranchResponse | null>(null);
  const [toggleError, setToggleError] = useState<string | null>(null);

  const { data, isLoading } = useGetBranchesQuery({
    search: search || undefined,
    status: (statusFilter as BranchStatus) || undefined,
  });

  const { data: deptsData } = useGetDepartmentsQuery({ pageSize: 100 });
  const { data: branchBatchesData } = useGetBatchesQuery(
    detailBranch ? { branchId: detailBranch.id, pageSize: 100 } : { pageSize: 1 },
    { skip: !detailBranch },
  );

  const [createBranch, { isLoading: creating }] = useCreateBranchMutation();
  const [updateBranch, { isLoading: updating }] = useUpdateBranchMutation();
  const [setBranchStatus, { isLoading: settingStatus }] = useSetBranchStatusMutation();

  const handleOpenCreate = () => {
    setEditingBranch(null);
    setCode('');
    setName('');
    setHomeDepartmentId(deptsData?.items?.[0]?.id || '');
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (branch: BranchResponse) => {
    setEditingBranch(branch);
    setCode(branch.code);
    setName(branch.name);
    setHomeDepartmentId(branch.homeDepartmentId || '');
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const handleClose = () => {
    setIsModalOpen(false);
    setEditingBranch(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!name.trim()) {
      setErrorMsg('Branch name is required');
      return;
    }
    if (!editingBranch && !code.trim()) {
      setErrorMsg('Branch code is required');
      return;
    }
    if (!homeDepartmentId) {
      setErrorMsg('Home Department is required');
      return;
    }

    try {
      if (editingBranch) {
        await updateBranch({
          id: editingBranch.id,
          name: name.trim(),
          homeDepartmentId,
        }).unwrap();
      } else {
        await createBranch({
          code: code.trim().toUpperCase(),
          name: name.trim(),
          homeDepartmentId,
        }).unwrap();
      }
      handleClose();
    } catch (err: any) {
      setErrorMsg(err?.data?.message || err?.data?.code || 'Operation failed');
    }
  };

  const handleConfirmStatusToggle = async () => {
    if (!confirmToggleBranch) return;
    setToggleError(null);

    const nextStatus =
      confirmToggleBranch.status === BranchStatus.ACTIVE
        ? BranchStatus.INACTIVE
        : BranchStatus.ACTIVE;

    try {
      await setBranchStatus({
        id: confirmToggleBranch.id,
        status: nextStatus,
      }).unwrap();
      setConfirmToggleBranch(null);
      if (detailBranch && detailBranch.id === confirmToggleBranch.id) {
        setDetailBranch({ ...detailBranch, status: nextStatus });
      }
    } catch (err: any) {
      setToggleError(
        err?.data?.message || err?.data?.code || 'Failed to update branch status. Active batches may be assigned to this branch.',
      );
    }
  };

  return (
    <div className="space-y-6 max-w-7xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2.5">
            <GitBranch className="w-6 h-6 text-indigo-400" />
            <span>Academic Branches</span>
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Programmes of study (e.g., CSE, ME, EE) tied to a home department, independent of student year.
          </p>
        </div>
        <button
          onClick={handleOpenCreate}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium transition shadow-lg shadow-indigo-600/25 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Branch</span>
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
            placeholder="Search branches by code or name..."
            className="w-full pl-9 pr-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
        >
          <option value="">All Statuses</option>
          <option value={BranchStatus.ACTIVE}>Active Only</option>
          <option value={BranchStatus.INACTIVE}>Inactive Only</option>
        </select>
      </div>

      {/* Table */}
      <div className="rounded-2xl bg-slate-900/60 border border-slate-800/80 overflow-hidden">
        {isLoading ? (
          <div className="py-16 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
            <span>Loading branches...</span>
          </div>
        ) : data?.items?.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-300">
              <thead className="text-xs uppercase bg-slate-950/60 text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-6 py-3.5 font-semibold">Code</th>
                  <th className="px-6 py-3.5 font-semibold">Branch Name</th>
                  <th className="px-6 py-3.5 font-semibold">Home Department</th>
                  <th className="px-6 py-3.5 font-semibold">Active Batches</th>
                  <th className="px-6 py-3.5 font-semibold">Status</th>
                  <th className="px-6 py-3.5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {data.items.map((branch) => (
                  <tr
                    key={branch.id}
                    className="hover:bg-slate-800/30 transition cursor-pointer"
                    onClick={() => setDetailBranch(branch)}
                  >
                    <td className="px-6 py-4 font-mono font-bold text-indigo-300">
                      <span className="px-2.5 py-1 rounded-md bg-indigo-500/10 border border-indigo-500/20">
                        {branch.code}
                      </span>
                    </td>
                    <td className="px-6 py-4 font-medium text-slate-100">
                      {branch.name}
                    </td>
                    <td className="px-6 py-4 text-slate-300">
                      <span className="flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-slate-400" />
                        <span>{branch.homeDepartment?.name || branch.homeDepartment?.code || '—'}</span>
                      </span>
                    </td>
                    <td className="px-6 py-4 text-slate-300">
                      <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-xs text-slate-200">
                        {branch.activeBatchesCount ?? 0}
                      </span>
                    </td>
                    <td className="px-6 py-4" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => {
                          setToggleError(null);
                          setConfirmToggleBranch(branch);
                        }}
                        title="Click to toggle status"
                        className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full font-medium transition cursor-pointer ${
                          branch.status === BranchStatus.ACTIVE
                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20'
                            : 'bg-slate-800 text-slate-400 border border-slate-700 hover:bg-slate-750'
                        }`}
                      >
                        {branch.status === BranchStatus.ACTIVE ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5" />
                        )}
                        <span>{branch.status}</span>
                      </button>
                    </td>
                    <td className="px-6 py-4 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => setDetailBranch(branch)}
                          className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition"
                          title="View Branch Details"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleOpenEdit(branch)}
                          className="p-1.5 text-slate-400 hover:text-indigo-400 hover:bg-slate-800 rounded-lg transition"
                          title="Edit Branch"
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
            No branches found. Click "Add Branch" to create a new programme.
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl relative">
            <button
              onClick={handleClose}
              className="absolute top-4 right-4 text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
            <h2 className="text-lg font-bold text-white mb-1 flex items-center gap-2">
              <GitBranch className="w-5 h-5 text-indigo-400" />
              <span>{editingBranch ? 'Edit Branch' : 'Add New Branch'}</span>
            </h2>
            <p className="text-xs text-slate-400 mb-4">
              {editingBranch
                ? 'Update branch details and home department assignment.'
                : 'Define a study programme (e.g. CSE) belonging to a department.'}
            </p>

            {errorMsg && (
              <div className="p-3 mb-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Branch Code {!editingBranch && <span className="text-rose-400">*</span>}
                </label>
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  disabled={Boolean(editingBranch)}
                  placeholder="e.g. CSE, ME, EE"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 disabled:opacity-50"
                  required
                />
                {editingBranch && (
                  <p className="text-[11px] text-slate-500 mt-1">Branch code cannot be modified once created.</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Branch Name <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Computer Science & Engineering"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Home Department <span className="text-rose-400">*</span>
                </label>
                <select
                  value={homeDepartmentId}
                  onChange={(e) => setHomeDepartmentId(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                  required
                >
                  <option value="">Select a Department...</option>
                  {deptsData?.items?.map((dept) => (
                    <option key={dept.id} value={dept.id}>
                      {dept.code} — {dept.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-2 rounded-xl text-sm font-medium text-slate-400 hover:text-white hover:bg-slate-800 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating || updating}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-medium transition shadow-lg shadow-indigo-600/25 flex items-center gap-2"
                >
                  {(creating || updating) && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{editingBranch ? 'Save Changes' : 'Create Branch'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation Dialog for Status Toggle */}
      {confirmToggleBranch && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl relative">
            <h3 className="text-lg font-bold text-white mb-2">
              {confirmToggleBranch.status === BranchStatus.ACTIVE
                ? 'Deactivate Branch?'
                : 'Reactivate Branch?'}
            </h3>
            <p className="text-sm text-slate-300 mb-4">
              {confirmToggleBranch.status === BranchStatus.ACTIVE ? (
                <>
                  Are you sure you want to deactivate{' '}
                  <span className="font-semibold text-white">
                    {confirmToggleBranch.name} ({confirmToggleBranch.code})
                  </span>
                  ? This will prevent new batches from being created under this branch.
                </>
              ) : (
                <>
                  Reactivating{' '}
                  <span className="font-semibold text-white">
                    {confirmToggleBranch.name} ({confirmToggleBranch.code})
                  </span>{' '}
                  will make it available again for batch creation.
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
                onClick={() => setConfirmToggleBranch(null)}
                className="px-4 py-2 rounded-xl text-sm font-medium text-slate-400 hover:text-white hover:bg-slate-800 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmStatusToggle}
                disabled={settingStatus}
                className={`px-4 py-2 rounded-xl text-sm font-medium text-white transition flex items-center gap-2 ${
                  confirmToggleBranch.status === BranchStatus.ACTIVE
                    ? 'bg-rose-600 hover:bg-rose-500'
                    : 'bg-emerald-600 hover:bg-emerald-500'
                }`}
              >
                {settingStatus && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {confirmToggleBranch.status === BranchStatus.ACTIVE
                    ? 'Confirm Deactivation'
                    : 'Confirm Reactivation'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Detail Drawer */}
      {detailBranch && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl relative max-h-[85vh] overflow-y-auto">
            <button
              onClick={() => setDetailBranch(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
                <GitBranch className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-white">{detailBranch.name}</h3>
                <span className="font-mono text-xs px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-300 border border-indigo-500/20">
                  {detailBranch.code}
                </span>
              </div>
            </div>

            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Home Department:</span>
                  <span className="text-slate-200 font-medium">
                    {detailBranch.homeDepartment?.name || detailBranch.homeDepartment?.code || '—'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Status:</span>
                  <span className={`font-semibold ${detailBranch.status === BranchStatus.ACTIVE ? 'text-emerald-400' : 'text-slate-400'}`}>
                    {detailBranch.status}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Active Batches:</span>
                  <span className="text-slate-200 font-medium">{detailBranch.activeBatchesCount ?? 0}</span>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <GraduationCap className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Batches under {detailBranch.code}</span>
                </h4>
                {branchBatchesData?.items?.length ? (
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {branchBatchesData.items.map((b) => (
                      <div
                        key={b.id}
                        className="p-2.5 rounded-lg bg-slate-950 border border-slate-800/80 flex items-center justify-between text-xs"
                      >
                        <span className="font-semibold text-white">{b.code}</span>
                        <span className="text-slate-400">Year {b.year}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 italic">No batches created for this branch yet.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
