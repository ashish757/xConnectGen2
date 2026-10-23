import React, { useState } from 'react';
import {
  Layers,
  Plus,
  Edit2,
  Eye,
  Loader2,
  AlertCircle,
  X,
  GraduationCap,
  Calendar,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import {
  useGetClustersQuery,
  useGetBatchesQuery,
  useCreateClusterMutation,
  useUpdateClusterMutation,
  useSetClusterStatusMutation,
} from '../api/apiSlice';
import { formatAcademicYear, ClusterStatus, type ClusterResponse } from '@xconnect/contracts';
import { getBatchGroupName } from '../utils/timetableLayout';

const ACADEMIC_YEARS = [
  { value: 1, label: formatAcademicYear(1) },
  { value: 2, label: formatAcademicYear(2) },
  { value: 3, label: formatAcademicYear(3) },
  { value: 4, label: formatAcademicYear(4) },
];

export const ClustersPage: React.FC = () => {
  const [yearFilter, setYearFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [detailCluster, setDetailCluster] = useState<ClusterResponse | null>(null);
  const [editingCluster, setEditingCluster] = useState<ClusterResponse | null>(null);
  const [year, setYear] = useState<number>(1);
  const [name, setName] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Status toggle confirmation
  const [confirmToggleCluster, setConfirmToggleCluster] = useState<ClusterResponse | null>(null);
  const [toggleError, setToggleError] = useState<string | null>(null);

  const { data, isLoading } = useGetClustersQuery(
    yearFilter || statusFilter
      ? {
          year: yearFilter ? parseInt(yearFilter, 10) : undefined,
          status: (statusFilter as ClusterStatus) || undefined,
        }
      : undefined,
  );
  const { data: batchesData } = useGetBatchesQuery(
    detailCluster ? { clusterId: detailCluster.id, pageSize: 100 } : { pageSize: 100 },
  );

  const [createCluster, { isLoading: creating }] = useCreateClusterMutation();
  const [updateCluster, { isLoading: updating }] = useUpdateClusterMutation();
  const [setClusterStatus, { isLoading: settingStatus }] = useSetClusterStatusMutation();

  const handleOpenCreate = () => {
    setEditingCluster(null);
    setYear(1);
    setName('');
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (cluster: ClusterResponse) => {
    setEditingCluster(cluster);
    setYear(cluster.year);
    setName(cluster.name);
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const handleClose = () => {
    setIsModalOpen(false);
    setEditingCluster(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    try {
      if (editingCluster) {
        await updateCluster({
          id: editingCluster.id,
          year,
          name: name.trim(),
        }).unwrap();
      } else {
        await createCluster({
          year,
          name: name.trim(),
        }).unwrap();
      }
      handleClose();
    } catch (err: any) {
      setErrorMsg(err?.data?.message || err?.data?.code || 'Operation failed');
    }
  };

  const handleConfirmStatusToggle = async () => {
    if (!confirmToggleCluster) return;
    setToggleError(null);

    const nextStatus =
      confirmToggleCluster.status === ClusterStatus.ACTIVE
        ? ClusterStatus.INACTIVE
        : ClusterStatus.ACTIVE;

    try {
      await setClusterStatus({
        id: confirmToggleCluster.id,
        status: nextStatus,
      }).unwrap();
      setConfirmToggleCluster(null);
      if (detailCluster && detailCluster.id === confirmToggleCluster.id) {
        setDetailCluster({ ...detailCluster, status: nextStatus });
      }
    } catch (err: any) {
      setToggleError(
        err?.data?.message ||
          err?.data?.code ||
          'Failed to update cluster status. Active batches may be assigned to this cluster.',
      );
    }
  };

  const clusterBatches = detailCluster
    ? batchesData?.items?.filter((b) => b.clusterId === detailCluster.id) || []
    : [];

  return (
    <div className="space-y-6 max-w-7xl">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2.5">
            <Layers className="w-6 h-6 text-indigo-400" />
            <span>Academic Clusters</span>
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Own the student year of study (1 to 4). Batches inherit their academic year directly from their assigned cluster.
          </p>
        </div>
        <button
          onClick={handleOpenCreate}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium transition shadow-lg shadow-indigo-600/25 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Cluster</span>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800/80 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
            Academic Year:
          </label>
          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="px-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          >
            <option value="">All Academic Years</option>
            {ACADEMIC_YEARS.map((y) => (
              <option key={y.value} value={y.value.toString()}>
                {y.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
            Status:
          </label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          >
            <option value="">All Statuses</option>
            <option value={ClusterStatus.ACTIVE}>Active Only</option>
            <option value={ClusterStatus.INACTIVE}>Inactive Only</option>
          </select>
        </div>
      </div>

      {/* Clusters Table */}
      <div className="rounded-2xl bg-slate-900/60 border border-slate-800/80 overflow-hidden">
        {isLoading ? (
          <div className="py-16 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
            <span>Loading clusters...</span>
          </div>
        ) : data?.items?.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-300">
              <thead className="text-xs uppercase bg-slate-950/60 text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-6 py-3.5 font-semibold">Cluster / Year</th>
                  <th className="px-6 py-3.5 font-semibold">Academic Year</th>
                  <th className="px-6 py-3.5 font-semibold">Status</th>
                  <th className="px-6 py-3.5 font-semibold">Created</th>
                  <th className="px-6 py-3.5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {data.items.map((cluster) => (
                  <tr
                    key={cluster.id}
                    className="hover:bg-slate-800/30 transition cursor-pointer"
                    onClick={() => setDetailCluster(cluster)}
                  >
                    <td className="px-6 py-4 font-medium text-slate-100 flex items-center gap-2">
                      <Layers className="w-4 h-4 text-indigo-400 shrink-0" />
                      <div>
                        <span>{cluster.name || `Year ${cluster.year}`}</span>
                        {cluster.name && cluster.name !== `Year ${cluster.year}` && (
                          <span className="block text-xs text-slate-400 font-normal">Year {cluster.year}</span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-indigo-500/10 text-indigo-300 border border-indigo-500/20">
                        {formatAcademicYear(cluster.year)}
                      </span>
                    </td>
                    <td className="px-6 py-4" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => {
                          setToggleError(null);
                          setConfirmToggleCluster(cluster);
                        }}
                        title="Click to toggle status"
                        className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full font-medium transition cursor-pointer ${
                          cluster.status === ClusterStatus.ACTIVE
                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20'
                            : 'bg-slate-800 text-slate-400 border border-slate-700 hover:bg-slate-755'
                        }`}
                      >
                        {cluster.status === ClusterStatus.ACTIVE ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5" />
                        )}
                        <span>{cluster.status}</span>
                      </button>
                    </td>
                    <td className="px-6 py-4 text-xs text-slate-400">
                      {new Date(cluster.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-6 py-4 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => setDetailCluster(cluster)}
                          className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition"
                          title="View Details"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleOpenEdit(cluster)}
                          className="p-1.5 text-slate-400 hover:text-indigo-400 hover:bg-slate-800 rounded-lg transition"
                          title="Edit Cluster"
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
            No clusters found for this selection. Click "Add Cluster" to create one.
          </div>
        )}
      </div>

      {/* Confirmation Dialog for Status Toggle */}
      {confirmToggleCluster && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl relative">
            <h3 className="text-lg font-bold text-white mb-2">
              {confirmToggleCluster.status === ClusterStatus.ACTIVE
                ? 'Deactivate Cluster?'
                : 'Reactivate Cluster?'}
            </h3>
            <p className="text-sm text-slate-300 mb-4">
              {confirmToggleCluster.status === ClusterStatus.ACTIVE ? (
                <>
                  Are you sure you want to deactivate{' '}
                  <span className="font-semibold text-white">{confirmToggleCluster.name}</span>?
                  This will prevent batches from being linked to this cluster.
                </>
              ) : (
                <>
                  Reactivating{' '}
                  <span className="font-semibold text-white">{confirmToggleCluster.name}</span> will
                  make it available again for batch creation.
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
                onClick={() => setConfirmToggleCluster(null)}
                className="px-4 py-2 rounded-xl text-sm font-medium text-slate-400 hover:text-white hover:bg-slate-800 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmStatusToggle}
                disabled={settingStatus}
                className={`px-4 py-2 rounded-xl text-sm font-medium text-white transition flex items-center gap-2 ${
                  confirmToggleCluster.status === ClusterStatus.ACTIVE
                    ? 'bg-rose-600 hover:bg-rose-500'
                    : 'bg-emerald-600 hover:bg-emerald-500'
                }`}
              >
                {settingStatus && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {confirmToggleCluster.status === ClusterStatus.ACTIVE
                    ? 'Confirm Deactivation'
                    : 'Confirm Reactivation'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cluster Detail Drawer / Modal */}
      {detailCluster && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl relative max-h-[85vh] overflow-y-auto">
            <button
              onClick={() => setDetailCluster(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">{detailCluster.name}</h2>
                <span className="text-xs font-semibold px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                  {formatAcademicYear(detailCluster.year)}
                </span>
              </div>
            </div>

            <div className="space-y-4 pt-2 border-t border-slate-800">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800/80">
                  <span className="text-slate-400 block mb-1">Status</span>
                  <span className={`font-semibold ${detailCluster.status === ClusterStatus.ACTIVE ? 'text-emerald-400' : 'text-slate-400'}`}>
                    {detailCluster.status}
                  </span>
                </div>
                <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800/80">
                  <span className="text-slate-400 block mb-1">Created Date</span>
                  <span className="text-slate-200 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    {new Date(detailCluster.createdAt).toLocaleDateString()}
                  </span>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <GraduationCap className="w-4 h-4 text-indigo-400" />
                  <span>Linked Batches ({clusterBatches.length})</span>
                </h3>
                {clusterBatches.length > 0 ? (
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {clusterBatches.map((b) => (
                      <div
                        key={b.id}
                        className="p-2.5 rounded-lg bg-slate-950 border border-slate-800/80 flex items-center justify-between text-xs"
                      >
                        <span className="font-semibold text-white">{b.code}</span>
                        <span className="text-slate-400">
                          {formatAcademicYear(b.year)}
                          {getBatchGroupName(b.batchGroup) ? ` • ${getBatchGroupName(b.batchGroup)}` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 italic p-3 rounded-lg bg-slate-950 border border-slate-800/60">
                    No batches assigned to this cluster yet.
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    handleOpenEdit(detailCluster);
                    setDetailCluster(null);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl shadow-md transition cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>Edit Cluster</span>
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
              {editingCluster ? 'Edit Cluster' : 'Add New Cluster'}
            </h2>
            <p className="text-xs text-slate-400 mb-5">
              Clusters organize batches belonging to a current year of study.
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
                  Cluster Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. 1st Year Alpha"
                  className="w-full px-3.5 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                  Academic Year
                </label>
                <select
                  value={year}
                  onChange={(e) => setYear(parseInt(e.target.value, 10))}
                  className="w-full px-3.5 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                >
                  {ACADEMIC_YEARS.map((y) => (
                    <option key={y.value} value={y.value}>
                      {y.label}
                    </option>
                  ))}
                </select>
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
                  <span>{editingCluster ? 'Save Changes' : 'Create Cluster'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
