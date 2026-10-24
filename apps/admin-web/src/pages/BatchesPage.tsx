import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  GraduationCap,
  Plus,
  Edit2,
  Eye,
  Loader2,
  AlertCircle,
  X,
  CheckCircle2,
  XCircle,
  Users,
  Layers,
} from 'lucide-react';
import {
  useGetBatchesQuery,
  useGetBranchesQuery,
  useGetClustersQuery,
  useGetBatchGroupsQuery,
  useGetStudentsQuery,
  useCreateBatchMutation,
  useUpdateBatchMutation,
  useSetBatchStatusMutation,
} from '../api/apiSlice';
import { BatchStatus, formatAcademicYear, type BatchResponse } from '@xconnect/contracts';
import { getBatchGroupName } from '../utils/timetableLayout';

export const BatchesPage: React.FC = () => {
  const [selectedBranch, setSelectedBranch] = useState<string>('');
  const [selectedCluster, setSelectedCluster] = useState<string>('');
  const [selectedGroup, setSelectedGroup] = useState<string>('');
  const [selectedStatus, setSelectedStatus] = useState<BatchStatus | ''>('');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [detailBatch, setDetailBatch] = useState<BatchResponse | null>(null);
  const [editingBatch, setEditingBatch] = useState<BatchResponse | null>(null);

  // Form states
  const [code, setCode] = useState('');
  const [branchId, setBranchId] = useState('');
  const [clusterId, setClusterId] = useState('');
  const [batchGroupId, setBatchGroupId] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Confirmation dialog for status toggle
  const [confirmToggleBatch, setConfirmToggleBatch] = useState<BatchResponse | null>(null);
  const [toggleError, setToggleError] = useState<string | null>(null);

  const { data: branchesData } = useGetBranchesQuery({ pageSize: 100 });
  const { data: clustersData } = useGetClustersQuery({ pageSize: 100 });
  const { data: batchGroupsData } = useGetBatchGroupsQuery({ pageSize: 100 });

  const { data: batchesData, isLoading } = useGetBatchesQuery({
    branchId: selectedBranch || undefined,
    clusterId: selectedCluster || undefined,
    batchGroupId: selectedGroup || undefined,
    status: (selectedStatus as BatchStatus) || undefined,
  });

  const { data: batchStudentsData } = useGetStudentsQuery(
    detailBatch ? { batchId: detailBatch.id, pageSize: 100 } : { pageSize: 1 },
    { skip: !detailBatch },
  );

  const [createBatch, { isLoading: creating }] = useCreateBatchMutation();
  const [updateBatch, { isLoading: updating }] = useUpdateBatchMutation();
  const [setStatus, { isLoading: settingStatus }] = useSetBatchStatusMutation();

  const handleOpenCreate = () => {
    setEditingBatch(null);
    setCode('');
    const defaultBranch = branchesData?.items?.[0]?.id || '';
    setBranchId(defaultBranch);
    setClusterId(clustersData?.items?.[0]?.id || '');
    const defaultSubgroups = batchGroupsData?.items?.filter((g) => g.branchId === defaultBranch) || [];
    setBatchGroupId(defaultSubgroups[0]?.id || '');
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (b: BatchResponse) => {
    setEditingBatch(b);
    setCode(b.code);
    setBranchId(b.branchId || '');
    setClusterId(b.clusterId);
    setBatchGroupId(b.batchGroupId || '');
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const handleClose = () => {
    setIsModalOpen(false);
    setEditingBatch(null);
  };

  const selectedClusterObj = clustersData?.items?.find((c) => c.id === clusterId);
  const derivedYear = selectedClusterObj?.year ?? 1;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!code.trim()) {
      setErrorMsg('Batch code is required');
      return;
    }
    if (!clusterId) {
      setErrorMsg('Cluster is required');
      return;
    }
    if (!branchId) {
      setErrorMsg('Academic branch is required');
      return;
    }

    const branchSubgroups = batchGroupsData?.items?.filter((g) => g.branchId === branchId) || [];
    const resolvedBatchGroupId = branchSubgroups.length > 0 && batchGroupId ? batchGroupId : undefined;

    try {
      if (editingBatch) {
        await updateBatch({
          id: editingBatch.id,
          code: code.trim(),
          clusterId,
          branchId,
          batchGroupId: resolvedBatchGroupId,
        }).unwrap();
      } else {
        await createBatch({
          code: code.trim(),
          clusterId,
          branchId,
          batchGroupId: resolvedBatchGroupId,
          status: BatchStatus.ACTIVE,
        }).unwrap();
      }
      handleClose();
    } catch (err: any) {
      setErrorMsg(err?.data?.message || err?.data?.code || 'Operation failed');
    }
  };

  const handleConfirmStatusToggle = async () => {
    if (!confirmToggleBatch) return;
    setToggleError(null);

    const nextStatus =
      confirmToggleBatch.status === BatchStatus.ACTIVE ? BatchStatus.INACTIVE : BatchStatus.ACTIVE;

    try {
      await setStatus({ id: confirmToggleBatch.id, status: nextStatus }).unwrap();
      setConfirmToggleBatch(null);
      if (detailBatch && detailBatch.id === confirmToggleBatch.id) {
        setDetailBatch({ ...detailBatch, status: nextStatus });
      }
    } catch (err: any) {
      setToggleError(
        err?.data?.message ||
          err?.data?.code ||
          'Failed to change batch status. Active students may be enrolled in this batch.',
      );
    }
  };

  // Maps
  const branchMap = new Map(branchesData?.items?.map((b) => [b.id, b]) || []);
  const clusterMap = new Map(clustersData?.items?.map((c) => [c.id, c]) || []);
  const groupMap = new Map(batchGroupsData?.items?.map((g) => [g.id, g.name]) || []);

  return (
    <div className="space-y-6 max-w-7xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2.5">
            <GraduationCap className="w-6 h-6 text-indigo-400" />
            <span>Academic Batches</span>
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Manage section classes linked to a branch programme, cluster (which dictates study year), and batch group.
          </p>
        </div>
        <button
          onClick={handleOpenCreate}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium transition shadow-lg shadow-indigo-600/25 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Batch</span>
        </button>
      </div>

      {/* Filters */}
      <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800/80 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
            Branch:
          </label>
          <select
            value={selectedBranch}
            onChange={(e) => setSelectedBranch(e.target.value)}
            className="px-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          >
            <option value="">All Branches</option>
            {branchesData?.items?.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} — {b.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
            Cluster:
          </label>
          <select
            value={selectedCluster}
            onChange={(e) => setSelectedCluster(e.target.value)}
            className="px-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          >
            <option value="">All Clusters</option>
            {clustersData?.items?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name || `Year ${c.year}`} (Year {c.year})
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
            Group:
          </label>
          <select
            value={selectedGroup}
            onChange={(e) => setSelectedGroup(e.target.value)}
            className="px-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          >
            <option value="">All Groups</option>
            {batchGroupsData?.items?.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
            Status:
          </label>
          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value as BatchStatus | '')}
            className="px-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          >
            <option value="">All Statuses</option>
            <option value={BatchStatus.ACTIVE}>Active Only</option>
            <option value={BatchStatus.INACTIVE}>Inactive Only</option>
          </select>
        </div>
      </div>

      {/* Batches Table */}
      <div className="rounded-2xl bg-slate-900/60 border border-slate-800/80 overflow-hidden">
        {isLoading ? (
          <div className="py-16 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
            <span>Loading batches...</span>
          </div>
        ) : batchesData?.items?.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-300">
              <thead className="text-xs uppercase bg-slate-950/60 text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-6 py-3.5 font-semibold">Batch Code</th>
                  <th className="px-6 py-3.5 font-semibold">Branch</th>
                  <th className="px-6 py-3.5 font-semibold">Cluster / Year</th>
                  <th className="px-6 py-3.5 font-semibold">Batch Group</th>
                  <th className="px-6 py-3.5 font-semibold">Status</th>
                  <th className="px-6 py-3.5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {batchesData.items.map((batch) => {
                  const bBranch = batch.branchId ? branchMap.get(batch.branchId) : null;
                  const bCluster = clusterMap.get(batch.clusterId);
                  const bGroupName = batch.batchGroupId
                    ? groupMap.get(batch.batchGroupId) || getBatchGroupName(batch.batchGroup)
                    : getBatchGroupName(batch.batchGroup) || '—';

                  return (
                    <tr
                      key={batch.id}
                      className="hover:bg-slate-800/30 transition cursor-pointer"
                      onClick={() => setDetailBatch(batch)}
                    >
                      <td className="px-6 py-4 font-semibold text-slate-100 flex items-center gap-2">
                        <GraduationCap className="w-4 h-4 text-indigo-400 shrink-0" />
                        <span>{batch.code}</span>
                      </td>
                      <td className="px-6 py-4 text-slate-300">
                        {bBranch ? (
                          <span className="font-mono text-xs px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-300 border border-indigo-500/20">
                            {bBranch.code}
                          </span>
                        ) : batch.departmentId ? (
                          <span className="text-slate-400 text-xs">Legacy Dept</span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-6 py-4 text-slate-300">
                        <div>
                          <span className="font-medium text-slate-200">
                            {bCluster?.name || `Year ${batch.year}`}
                          </span>
                          <span className="text-xs text-slate-400 ml-1.5">
                            ({formatAcademicYear(batch.year)})
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-xs text-slate-400">
                        {bGroupName !== '—' ? (
                          <span className="px-2 py-0.5 rounded bg-indigo-950/40 border border-indigo-500/30 text-indigo-300 font-medium">
                            {bGroupName}
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded text-[11px] font-medium bg-slate-900 border border-slate-800 text-slate-500">
                            Unsegregated
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => {
                            setToggleError(null);
                            setConfirmToggleBatch(batch);
                          }}
                          title="Click to toggle status"
                          className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full font-medium transition cursor-pointer ${
                            batch.status === BatchStatus.ACTIVE
                              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20'
                              : 'bg-slate-800 text-slate-400 border border-slate-700 hover:bg-slate-750'
                          }`}
                        >
                          {batch.status === BatchStatus.ACTIVE ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5" />
                          )}
                          <span>{batch.status}</span>
                        </button>
                      </td>
                      <td className="px-6 py-4 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1.5">
                          <Link
                            to={`/batches/${batch.id}/sections`}
                            className="p-1.5 text-slate-400 hover:text-emerald-400 hover:bg-slate-800 rounded-lg transition"
                            title="Manage Custom & Lab Groups (G1, G2, Electives)"
                          >
                            <Users className="w-4 h-4" />
                          </Link>
                          <button
                            onClick={() => setDetailBatch(batch)}
                            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition"
                            title="View Batch Details"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleOpenEdit(batch)}
                            className="p-1.5 text-slate-400 hover:text-indigo-400 hover:bg-slate-800 rounded-lg transition"
                            title="Edit Batch"
                          >
                            <Edit2 className="w-4 h-4" />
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
            No batches found for this selection. Click "Add Batch" to create one.
          </div>
        )}
      </div>

      {/* Confirmation Dialog for Status Toggle */}
      {confirmToggleBatch && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl relative">
            <h3 className="text-lg font-bold text-white mb-2">
              {confirmToggleBatch.status === BatchStatus.ACTIVE
                ? 'Deactivate Batch?'
                : 'Reactivate Batch?'}
            </h3>
            <p className="text-sm text-slate-300 mb-4">
              {confirmToggleBatch.status === BatchStatus.ACTIVE ? (
                <>
                  Are you sure you want to deactivate{' '}
                  <span className="font-semibold text-white">{confirmToggleBatch.code}</span>?
                  This will prevent active student enrolments and timetable assignments.
                </>
              ) : (
                <>
                  Reactivating{' '}
                  <span className="font-semibold text-white">{confirmToggleBatch.code}</span> will
                  make it available again for timetable scheduling and student enrolment.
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
                onClick={() => setConfirmToggleBatch(null)}
                className="px-4 py-2 rounded-xl text-sm font-medium text-slate-400 hover:text-white hover:bg-slate-800 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmStatusToggle}
                disabled={settingStatus}
                className={`px-4 py-2 rounded-xl text-sm font-medium text-white transition flex items-center gap-2 ${
                  confirmToggleBatch.status === BatchStatus.ACTIVE
                    ? 'bg-rose-600 hover:bg-rose-500'
                    : 'bg-emerald-600 hover:bg-emerald-500'
                }`}
              >
                {settingStatus && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {confirmToggleBatch.status === BatchStatus.ACTIVE
                    ? 'Confirm Deactivation'
                    : 'Confirm Reactivation'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Detail Drawer */}
      {detailBatch && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl relative max-h-[85vh] overflow-y-auto">
            <button
              onClick={() => setDetailBatch(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
                <GraduationCap className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">{detailBatch.code}</h2>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-xs font-semibold px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                    {formatAcademicYear(detailBatch.year)}
                  </span>
                  {getBatchGroupName(detailBatch.batchGroup) && (
                    <span className="text-xs font-semibold px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                      {getBatchGroupName(detailBatch.batchGroup)}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-4 pt-2 border-t border-slate-800">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800/80">
                  <span className="text-slate-400 block mb-1">Branch</span>
                  <span className="font-semibold text-slate-200">
                    {detailBatch.branchId ? branchMap.get(detailBatch.branchId)?.name || '—' : '—'}
                  </span>
                </div>
                <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800/80">
                  <span className="text-slate-400 block mb-1">Cluster</span>
                  <span className="font-semibold text-slate-200">
                    {clusterMap.get(detailBatch.clusterId)?.name || '—'}
                  </span>
                </div>
                <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800/80">
                  <span className="text-slate-400 block mb-1">Status</span>
                  <span className={`font-semibold ${detailBatch.status === BatchStatus.ACTIVE ? 'text-emerald-400' : 'text-slate-400'}`}>
                    {detailBatch.status}
                  </span>
                </div>
                <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800/80">
                  <span className="text-slate-400 block mb-1">Derived Year</span>
                  <span className="font-semibold text-indigo-300">
                    Year {detailBatch.year} ({formatAcademicYear(detailBatch.year)})
                  </span>
                </div>
              </div>

              {/* Enrolled Students in this batch */}
              <div>
                <h3 className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-indigo-400" />
                    <span>Enrolled Students ({batchStudentsData?.items?.length ?? 0})</span>
                  </span>
                </h3>
                {batchStudentsData?.items?.length ? (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                    {batchStudentsData.items.map((s) => (
                      <div
                        key={s.id}
                        className="p-2.5 rounded-lg bg-slate-950 border border-slate-800/80 flex items-center justify-between text-xs"
                      >
                        <div>
                          <span className="font-semibold text-white">{s.name}</span>
                          <span className="text-slate-400 ml-2 font-mono">
                            ({s.admissionNumber})
                          </span>
                        </div>
                        <span className="text-slate-400">{s.collegeEmail}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 italic p-3 rounded-lg bg-slate-950 border border-slate-800/60">
                    No students currently enrolled in this batch.
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-800">
                <Link
                  to={`/batches/${detailBatch.id}/sections`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-xl transition cursor-pointer border border-slate-700"
                >
                  <Layers className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Manage Sections</span>
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    handleOpenEdit(detailBatch);
                    setDetailBatch(null);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl shadow-md transition cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>Edit Batch</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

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
            <h2 className="text-lg font-bold text-white mb-1">
              {editingBatch ? 'Edit Batch' : 'Add New Batch'}
            </h2>
            <p className="text-xs text-slate-400 mb-5">
              Specify code and associate with a Branch, Cluster, and Batch Group. Year is strictly derived from the Cluster.
            </p>

            {errorMsg && (
              <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                  Batch Code <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="e.g. CSE-A, ME-1"
                  className="w-full px-3.5 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-slate-100 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                  Academic Branch <span className="text-rose-400">*</span>
                </label>
                <select
                  required
                  value={branchId}
                  onChange={(e) => {
                    const newBranch = e.target.value;
                    setBranchId(newBranch);
                    const branchSubgroups = batchGroupsData?.items?.filter((g) => g.branchId === newBranch) || [];
                    if (!branchSubgroups.some((g) => g.id === batchGroupId)) {
                      setBatchGroupId(branchSubgroups[0]?.id || '');
                    }
                  }}
                  className="w-full px-3.5 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                >
                  <option value="">Select Branch...</option>
                  {branchesData?.items?.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} — {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                  Cluster (Determines Year) <span className="text-rose-400">*</span>
                </label>
                <select
                  required
                  value={clusterId}
                  onChange={(e) => setClusterId(e.target.value)}
                  className="w-full px-3.5 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                >
                  <option value="">Select Cluster...</option>
                  {clustersData?.items?.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name || `Year ${c.year}`} (Year {c.year} — {formatAcademicYear(c.year)})
                    </option>
                  ))}
                </select>
              </div>

              {/* Derived Year Display */}
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-400">Derived Academic Year:</span>
                <span className="font-bold text-indigo-400">
                  Year {derivedYear} ({formatAcademicYear(derivedYear)})
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                  Branch Subgroup
                </label>
                {branchId ? (
                  (() => {
                    const branchSubgroups =
                      batchGroupsData?.items?.filter((g) => g.branchId === branchId) || [];
                    if (branchSubgroups.length === 0) {
                      return (
                        <div>
                          <div className="p-3 bg-slate-950/60 border border-slate-800 rounded-xl text-xs text-slate-400 flex items-center justify-between">
                            <span>No subgroups created for this branch</span>
                            <span className="text-[10px] font-semibold text-slate-400 uppercase px-2 py-0.5 rounded bg-slate-900 border border-slate-800">
                              Unsegregated
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-1">
                            Batches in this branch will not have a group tag and have unrestricted subject choices.
                          </p>
                        </div>
                      );
                    }
                    return (
                      <select
                        value={batchGroupId}
                        onChange={(e) => setBatchGroupId(e.target.value)}
                        className="w-full px-3.5 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                      >
                        <option value="">None (Unsegregated)</option>
                        {branchSubgroups.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name}
                          </option>
                        ))}
                      </select>
                    );
                  })()
                ) : (
                  <div className="p-2.5 bg-slate-950/40 border border-slate-800 rounded-xl text-xs text-slate-500">
                    Select a branch first to see available subgroups.
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-2 text-sm text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating || updating}
                  className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl shadow-md transition disabled:opacity-50 flex items-center gap-2 cursor-pointer"
                >
                  {(creating || updating) && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{editingBatch ? 'Save Changes' : 'Create Batch'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
