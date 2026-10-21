import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CalendarDays,
  Plus,
  Edit3,
  CheckCircle,
  Archive,
  Loader2,
  AlertCircle,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import {
  useGetTimetablesQuery,
  useGetBatchesQuery,
  useCreateTimetableMutation,
  useApplyTimetableFromMutation,
  useSetTimetableStatusMutation,
} from '../api/apiSlice';
import {
  TimetableStatus,
  type TimetableResponse,
} from '@xconnect/contracts';

export const TimetablesPage: React.FC = () => {
  const navigate = useNavigate();
  const [batchFilter, setBatchFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<TimetableStatus | 'ALL'>('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 12;

  // New timetable modal
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [batchId, setBatchId] = useState('');
  const [name, setName] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState(
    new Date().toISOString().split('T')[0],
  );
  const [effectiveTo, setEffectiveTo] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);

  // Activation modal
  const [activateModal, setActivateModal] = useState<{
    isOpen: boolean;
    timetable: TimetableResponse | null;
    fromDate: string;
  }>({
    isOpen: false,
    timetable: null,
    fromDate: new Date().toISOString().split('T')[0],
  });
  const [activateError, setActivateError] = useState<string | null>(null);

  const { data: batchesData } = useGetBatchesQuery({ pageSize: 100 });
  const { data, isLoading, refetch } = useGetTimetablesQuery({
    batchId: batchFilter || undefined,
    status: statusFilter === 'ALL' ? undefined : statusFilter,
    page,
    pageSize,
  });

  const [createTimetable, { isLoading: isCreating }] = useCreateTimetableMutation();
  const [applyFrom, { isLoading: isActivating }] = useApplyTimetableFromMutation();
  const [setStatus] = useSetTimetableStatusMutation();

  const handleOpenCreate = () => {
    setBatchId(batchesData?.items?.[0]?.id || '');
    setName('');
    setEffectiveFrom(new Date().toISOString().split('T')[0]);
    setEffectiveTo('');
    setCreateError(null);
    setIsCreateModalOpen(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);

    const targetBatchId = batchId || batchesData?.items?.[0]?.id;
    if (!targetBatchId || !name.trim() || !effectiveFrom) {
      setCreateError('Batch, timetable name, and effective from date are required.');
      return;
    }

    try {
      const created = await createTimetable({
        batchId: targetBatchId,
        name: name.trim(),
        effectiveFrom,
        effectiveTo: effectiveTo || null,
      }).unwrap();

      setIsCreateModalOpen(false);
      refetch();
      navigate(`/timetables/${created.id}/edit`);
    } catch (err: any) {
      setCreateError(
        err?.data?.message || err?.message || 'Failed to create timetable.',
      );
    }
  };

  const handleOpenActivate = (tt: TimetableResponse) => {
    setActivateModal({
      isOpen: true,
      timetable: tt,
      fromDate: tt.effectiveFrom || new Date().toISOString().split('T')[0],
    });
    setActivateError(null);
  };

  const handleConfirmActivate = async () => {
    if (!activateModal.timetable) return;
    setActivateError(null);

    try {
      await applyFrom({
        id: activateModal.timetable.id,
        fromDate: activateModal.fromDate,
      }).unwrap();
      setActivateModal({ isOpen: false, timetable: null, fromDate: '' });
      refetch();
    } catch (err: any) {
      setActivateError(
        err?.data?.message || err?.message || 'Failed to activate timetable.',
      );
    }
  };

  const handleArchive = async (id: string) => {
    if (!confirm('Are you sure you want to archive this timetable?')) return;
    try {
      await setStatus({ id, status: TimetableStatus.ARCHIVED }).unwrap();
      refetch();
    } catch (err: any) {
      alert(err?.data?.message || 'Failed to archive timetable.');
    }
  };

  const timetables = data?.items || [];
  const totalPages = Math.ceil((data?.total || 0) / pageSize);

  return (
    <div className="space-y-6 max-w-7xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2.5">
            <CalendarDays className="w-6 h-6 text-indigo-400" />
            <span>Weekly Timetables</span>
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Build, review, and activate weekly schedule patterns for student batches.
          </p>
        </div>

        <button
          onClick={handleOpenCreate}
          className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold rounded-xl shadow-lg shadow-indigo-600/20 transition cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>New Timetable</span>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row gap-3 items-center justify-between bg-slate-900/60 p-3 rounded-2xl border border-slate-800/80">
        <div className="w-full sm:w-64">
          <select
            value={batchFilter}
            onChange={(e) => {
              setBatchFilter(e.target.value);
              setPage(1);
            }}
            className="w-full px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white focus:outline-none focus:border-indigo-500 cursor-pointer"
          >
            <option value="">All Batches</option>
            {batchesData?.items?.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} ({b.batchGroup})
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          {(['ALL', TimetableStatus.DRAFT, TimetableStatus.ACTIVE, TimetableStatus.ARCHIVED] as const).map(
            (status) => (
              <button
                key={status}
                onClick={() => {
                  setStatusFilter(status);
                  setPage(1);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  statusFilter === status
                    ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/30'
                    : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800'
                }`}
              >
                {status === 'ALL' ? 'All Status' : status}
              </button>
            ),
          )}
        </div>
      </div>

      {/* Timetables Grid */}
      {isLoading ? (
        <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-400">
          <Loader2 className="w-7 h-7 animate-spin text-indigo-400" />
          <span className="text-sm">Loading timetables...</span>
        </div>
      ) : timetables.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {timetables.map((tt) => {
            const isDraft = tt.status === TimetableStatus.DRAFT;
            const isActive = tt.status === TimetableStatus.ACTIVE;
            const isArchived = tt.status === TimetableStatus.ARCHIVED;

            return (
              <div
                key={tt.id}
                className="bg-slate-900/60 rounded-2xl border border-slate-800/80 p-5 flex flex-col justify-between hover:border-slate-700 transition shadow-lg group"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                        {tt.batchCode}
                      </span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-300 border border-indigo-500/20 ml-2">
                        {tt.batchGroup}
                      </span>
                      <h3 className="text-base font-bold text-white mt-2 group-hover:text-indigo-300 transition">
                        {tt.name}
                      </h3>
                    </div>

                    <span
                      className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${
                        isActive
                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                          : isDraft
                          ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                          : 'bg-slate-800 text-slate-400 border-slate-700'
                      }`}
                    >
                      {tt.status}
                    </span>
                  </div>

                  <div className="text-xs text-slate-400 space-y-1 font-mono">
                    <p>
                      Effective: {tt.effectiveFrom}{' '}
                      {tt.effectiveTo ? `to ${tt.effectiveTo}` : '(Ongoing)'}
                    </p>
                    <p className="text-slate-500">
                      Slots Configured: {tt.slots?.length || 0}
                    </p>
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-800/80 flex items-center justify-between gap-2 mt-4">
                  <button
                    onClick={() => navigate(`/timetables/${tt.id}/edit`)}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition flex items-center gap-1.5 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Open Grid Editor</span>
                  </button>

                  <div className="flex items-center gap-1">
                    {isDraft && (
                      <button
                        onClick={() => handleOpenActivate(tt)}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 text-xs font-semibold transition flex items-center gap-1 cursor-pointer"
                        title="Activate and generate lectures"
                      >
                        <CheckCircle className="w-3.5 h-3.5" />
                        <span>Activate</span>
                      </button>
                    )}

                    {!isArchived && (
                      <button
                        onClick={() => handleArchive(tt.id)}
                        className="p-1.5 hover:bg-slate-800 text-slate-500 hover:text-slate-300 rounded-lg transition cursor-pointer"
                        title="Archive"
                      >
                        <Archive className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="py-20 text-center text-slate-500 bg-slate-900/30 rounded-2xl border border-slate-800/60">
          <CalendarDays className="w-10 h-10 mx-auto mb-2 opacity-40 text-slate-400" />
          <p className="text-sm font-medium">No timetables found.</p>
          <p className="text-xs text-slate-500 mt-1">
            Create your first weekly pattern to start generating lectures.
          </p>
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between px-4 py-3 bg-slate-900/60 rounded-xl border border-slate-800 text-xs text-slate-400">
          <span>
            Page {page} of {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="px-3 py-1 bg-slate-800 text-white rounded-lg disabled:opacity-40 cursor-pointer"
            >
              Previous
            </button>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="px-3 py-1 bg-slate-800 text-white rounded-lg disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Create Modal */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6 shadow-2xl">
            <h2 className="text-lg font-bold text-white mb-4">
              Create Weekly Timetable
            </h2>

            {createError && (
              <div className="mb-4 p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-400 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{createError}</span>
              </div>
            )}

            <form onSubmit={handleCreateSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                  Academic Batch
                </label>
                <select
                  value={batchId}
                  onChange={(e) => setBatchId(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-indigo-500 cursor-pointer"
                >
                  {batchesData?.items?.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} ({b.batchGroup} - Year {b.year})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                  Timetable Name / Label
                </label>
                <input
                  type="text"
                  placeholder="e.g. Fall 2026 Regular Term"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                    Effective From
                  </label>
                  <input
                    type="date"
                    value={effectiveFrom}
                    onChange={(e) => setEffectiveFrom(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                    Effective To (Optional)
                  </label>
                  <input
                    type="date"
                    value={effectiveTo}
                    onChange={(e) => setEffectiveTo(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="px-4 py-2 text-xs text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl shadow-md transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isCreating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Create & Launch Grid</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Activation Modal */}
      {activateModal.isOpen && activateModal.timetable && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6 shadow-2xl">
            <div className="flex items-center gap-3 text-emerald-400 mb-3">
              <Sparkles className="w-6 h-6" />
              <h2 className="text-lg font-bold text-white">
                Activate Timetable Pattern
              </h2>
            </div>

            <p className="text-xs text-slate-400 mb-4">
              Activating{' '}
              <strong className="text-white">
                {activateModal.timetable.name} ({activateModal.timetable.batchCode})
              </strong>{' '}
              will make it the canonical active pattern for the batch, trigger lecture
              generation, and supersede any previous active pattern.
            </p>

            {activateError && (
              <div className="mb-4 p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-400 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{activateError}</span>
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                  Apply Schedule From Date
                </label>
                <input
                  type="date"
                  value={activateModal.fromDate}
                  onChange={(e) =>
                    setActivateModal((prev) => ({
                      ...prev,
                      fromDate: e.target.value,
                    }))
                  }
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono text-white focus:outline-none focus:border-indigo-500"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Existing future uncompleted lectures from this date onward will be
                  synchronized to this pattern.
                </p>
              </div>

              <div className="flex justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={() =>
                    setActivateModal({ isOpen: false, timetable: null, fromDate: '' })
                  }
                  className="px-4 py-2 text-xs text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isActivating}
                  onClick={handleConfirmActivate}
                  className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-xl shadow-md transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isActivating ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ArrowRight className="w-3.5 h-3.5" />
                  )}
                  <span>Confirm Activation</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
