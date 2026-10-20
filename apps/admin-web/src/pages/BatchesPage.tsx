import React, { useState } from 'react';
import {
  GraduationCap,
  Plus,
  Edit2,
  Loader2,
  AlertCircle,
  X,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import {
  useGetBatchesQuery,
  useGetDepartmentsQuery,
  useGetClustersQuery,
  useCreateBatchMutation,
  useUpdateBatchMutation,
  useSetBatchStatusMutation,
} from '../api/apiSlice';
import { BatchStatus, type BatchResponse } from '@xconnect/contracts';

export const BatchesPage: React.FC = () => {
  const [selectedDept, setSelectedDept] = useState<string>('');
  const [selectedCluster, setSelectedCluster] = useState<string>('');
  const [selectedStatus, setSelectedStatus] = useState<BatchStatus | ''>('');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBatch, setEditingBatch] = useState<BatchResponse | null>(null);

  // Form states
  const [code, setCode] = useState('');
  const [year, setYear] = useState<number>(new Date().getFullYear());
  const [clusterId, setClusterId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [batchGroup, setBatchGroup] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: deptsData } = useGetDepartmentsQuery({ pageSize: 100 });
  const { data: clustersData } = useGetClustersQuery({ pageSize: 100 });

  const { data: batchesData, isLoading } = useGetBatchesQuery({
    departmentId: selectedDept || undefined,
    clusterId: selectedCluster || undefined,
    status: (selectedStatus as BatchStatus) || undefined,
  });

  const [createBatch, { isLoading: creating }] = useCreateBatchMutation();
  const [updateBatch, { isLoading: updating }] = useUpdateBatchMutation();
  const [setStatus] = useSetBatchStatusMutation();

  const handleOpenCreate = () => {
    setEditingBatch(null);
    setCode('');
    setYear(new Date().getFullYear());
    setClusterId(clustersData?.items?.[0]?.id || '');
    setDepartmentId(deptsData?.items?.[0]?.id || '');
    setBatchGroup('');
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (b: BatchResponse) => {
    setEditingBatch(b);
    setCode(b.code);
    setYear(b.year);
    setClusterId(b.clusterId);
    setDepartmentId(b.departmentId);
    setBatchGroup(b.batchGroup || '');
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const handleClose = () => {
    setIsModalOpen(false);
    setEditingBatch(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    try {
      if (editingBatch) {
        await updateBatch({
          id: editingBatch.id,
          code: code.trim(),
          year,
          clusterId,
          departmentId,
          batchGroup: batchGroup.trim() || null,
        }).unwrap();
      } else {
        await createBatch({
          code: code.trim(),
          year,
          clusterId,
          departmentId,
          batchGroup: batchGroup.trim() || null,
          status: BatchStatus.ACTIVE,
        }).unwrap();
      }
      handleClose();
    } catch (err: any) {
      setErrorMsg(err?.data?.message || err?.data?.code || 'Operation failed');
    }
  };

  const handleToggleStatus = async (batch: BatchResponse) => {
    const nextStatus =
      batch.status === BatchStatus.ACTIVE ? BatchStatus.INACTIVE : BatchStatus.ACTIVE;
    await setStatus({ id: batch.id, status: nextStatus });
  };

  // Map helper names
  const deptMap = new Map(deptsData?.items?.map((d) => [d.id, d.name]) || []);
  const clusterMap = new Map(clustersData?.items?.map((c) => [c.id, c.name]) || []);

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
            Manage section classes linked to clusters and academic departments.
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

      {/* Filter Bar */}
      <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800/80 flex flex-wrap items-center gap-3">
        <div>
          <label className="text-xs text-slate-400 block mb-1">Department</label>
          <select
            value={selectedDept}
            onChange={(e) => setSelectedDept(e.target.value)}
            className="px-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          >
            <option value="">All Departments</option>
            {deptsData?.items?.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.code})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="text-xs text-slate-400 block mb-1">Cluster</label>
          <select
            value={selectedCluster}
            onChange={(e) => setSelectedCluster(e.target.value)}
            className="px-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          >
            <option value="">All Clusters</option>
            {clustersData?.items?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.year})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="text-xs text-slate-400 block mb-1">Status</label>
          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value as BatchStatus)}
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
                  <th className="px-6 py-3.5 font-semibold">Department</th>
                  <th className="px-6 py-3.5 font-semibold">Cluster</th>
                  <th className="px-6 py-3.5 font-semibold">Year / Group</th>
                  <th className="px-6 py-3.5 font-semibold">Status</th>
                  <th className="px-6 py-3.5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {batchesData.items.map((batch) => (
                  <tr key={batch.id} className="hover:bg-slate-800/30 transition">
                    <td className="px-6 py-4 font-semibold text-slate-100">{batch.code}</td>
                    <td className="px-6 py-4 text-slate-300">
                      {deptMap.get(batch.departmentId) || batch.departmentId.slice(0, 8)}
                    </td>
                    <td className="px-6 py-4 text-slate-300">
                      {clusterMap.get(batch.clusterId) || batch.clusterId.slice(0, 8)}
                    </td>
                    <td className="px-6 py-4 text-xs text-slate-400">
                      Year {batch.year} {batch.batchGroup ? `• ${batch.batchGroup}` : ''}
                    </td>
                    <td className="px-6 py-4">
                      <button
                        onClick={() => handleToggleStatus(batch)}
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
                    <td className="px-6 py-4 text-right">
                      <button
                        onClick={() => handleOpenEdit(batch)}
                        className="p-1.5 text-slate-400 hover:text-indigo-400 hover:bg-slate-800 rounded-lg transition"
                        title="Edit Batch"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-16 text-center text-slate-500 text-sm">
            No batches matching selected criteria.
          </div>
        )}
      </div>

      {/* Modal */}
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
              Specify code and associate with a Department and Year Cluster.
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
                  Batch Code
                </label>
                <input
                  type="text"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="e.g. CSE-2024-A"
                  className="w-full px-3.5 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-slate-100 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                  Academic Department
                </label>
                <select
                  required
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  className="w-full px-3.5 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                >
                  <option value="">Select Department...</option>
                  {deptsData?.items?.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                  Cluster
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
                      {c.name} ({c.year})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                    Year
                  </label>
                  <input
                    type="number"
                    required
                    value={year}
                    onChange={(e) => setYear(parseInt(e.target.value, 10))}
                    className="w-full px-3.5 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                    Group (Optional)
                  </label>
                  <input
                    type="text"
                    value={batchGroup}
                    onChange={(e) => setBatchGroup(e.target.value)}
                    placeholder="e.g. Group 1"
                    className="w-full px-3.5 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                  />
                </div>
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
