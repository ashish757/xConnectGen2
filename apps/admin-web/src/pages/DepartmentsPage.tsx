import React, { useState } from 'react';
import {
  Building2,
  Plus,
  Search,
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
  useGetDepartmentsQuery,
  useGetBatchesQuery,
  useCreateDepartmentMutation,
  useUpdateDepartmentMutation,
  useSetDepartmentStatusMutation,
} from '../api/apiSlice';
import { DepartmentStatus, formatAcademicYear, type DepartmentResponse } from '@xconnect/contracts';
import { getBatchGroupName } from '../utils/timetableLayout';

export const DepartmentsPage: React.FC = () => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [detailDept, setDetailDept] = useState<DepartmentResponse | null>(null);
  const [editingDept, setEditingDept] = useState<DepartmentResponse | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Status toggle confirmation
  const [confirmToggleDept, setConfirmToggleDept] = useState<DepartmentResponse | null>(null);
  const [toggleError, setToggleError] = useState<string | null>(null);

  const { data, isLoading } = useGetDepartmentsQuery({
    search: search || undefined,
    status: (statusFilter as DepartmentStatus) || undefined,
  });
  const { data: deptBatchesData } = useGetBatchesQuery(
    detailDept ? { departmentId: detailDept.id, pageSize: 100 } : { pageSize: 1 },
    { skip: !detailDept },
  );

  const [createDept, { isLoading: creating }] = useCreateDepartmentMutation();
  const [updateDept, { isLoading: updating }] = useUpdateDepartmentMutation();
  const [setDepartmentStatus, { isLoading: settingStatus }] = useSetDepartmentStatusMutation();

  const handleOpenCreate = () => {
    setEditingDept(null);
    setName('');
    setCode('');
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (dept: DepartmentResponse) => {
    setEditingDept(dept);
    setName(dept.name);
    setCode(dept.code);
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const handleClose = () => {
    setIsModalOpen(false);
    setEditingDept(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    try {
      if (editingDept) {
        await updateDept({
          id: editingDept.id,
          name: name.trim(),
          code: code.trim().toUpperCase(),
        }).unwrap();
      } else {
        await createDept({
          name: name.trim(),
          code: code.trim().toUpperCase(),
        }).unwrap();
      }
      handleClose();
    } catch (err: any) {
      setErrorMsg(err?.data?.message || err?.data?.code || 'Operation failed');
    }
  };

  const handleConfirmStatusToggle = async () => {
    if (!confirmToggleDept) return;
    setToggleError(null);

    const nextStatus =
      confirmToggleDept.status === DepartmentStatus.ACTIVE
        ? DepartmentStatus.INACTIVE
        : DepartmentStatus.ACTIVE;

    try {
      await setDepartmentStatus({
        id: confirmToggleDept.id,
        status: nextStatus,
      }).unwrap();
      setConfirmToggleDept(null);
      if (detailDept && detailDept.id === confirmToggleDept.id) {
        setDetailDept({ ...detailDept, status: nextStatus });
      }
    } catch (err: any) {
      setToggleError(
        err?.data?.message ||
          err?.data?.code ||
          'Failed to update department status. Active branches or teachers may belong to this department.',
      );
    }
  };

  return (
    <div className="space-y-6 max-w-7xl">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2.5">
            <Building2 className="w-6 h-6 text-indigo-400" />
            <span>Academic Departments</span>
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Configure academic departments (e.g. Computer Science, Mechanical Engineering) which house faculty, branches, and subjects.
          </p>
        </div>
        <button
          onClick={handleOpenCreate}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium transition shadow-lg shadow-indigo-600/25 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Department</span>
        </button>
      </div>

      {/* Filter / Search Bar */}
      <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800/80 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by department name or code..."
            className="w-full pl-9 pr-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
        >
          <option value="">All Statuses</option>
          <option value={DepartmentStatus.ACTIVE}>Active Only</option>
          <option value={DepartmentStatus.INACTIVE}>Inactive Only</option>
        </select>
      </div>

      {/* Departments Table */}
      <div className="rounded-2xl bg-slate-900/60 border border-slate-800/80 overflow-hidden">
        {isLoading ? (
          <div className="py-16 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
            <span>Loading departments...</span>
          </div>
        ) : data?.items?.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-300">
              <thead className="text-xs uppercase bg-slate-950/60 text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-6 py-3.5 font-semibold">Department Name</th>
                  <th className="px-6 py-3.5 font-semibold">Dept Code</th>
                  <th className="px-6 py-3.5 font-semibold">Status</th>
                  <th className="px-6 py-3.5 font-semibold">Created</th>
                  <th className="px-6 py-3.5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {data.items.map((dept) => (
                  <tr
                    key={dept.id}
                    className="hover:bg-slate-800/30 transition cursor-pointer"
                    onClick={() => setDetailDept(dept)}
                  >
                    <td className="px-6 py-4 font-medium text-slate-100 flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-indigo-400 shrink-0" />
                      <span>{dept.name}</span>
                    </td>
                    <td className="px-6 py-4">
                      <span className="font-mono text-xs px-2.5 py-1 rounded-md bg-indigo-500/10 text-indigo-300 border border-indigo-500/20">
                        {dept.code}
                      </span>
                    </td>
                    <td className="px-6 py-4" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => {
                          setToggleError(null);
                          setConfirmToggleDept(dept);
                        }}
                        title="Click to toggle status"
                        className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full font-medium transition cursor-pointer ${
                          dept.status === DepartmentStatus.ACTIVE
                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20'
                            : 'bg-slate-800 text-slate-400 border border-slate-700 hover:bg-slate-750'
                        }`}
                      >
                        {dept.status === DepartmentStatus.ACTIVE ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5" />
                        )}
                        <span>{dept.status}</span>
                      </button>
                    </td>
                    <td className="px-6 py-4 text-xs text-slate-400">
                      {new Date(dept.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-6 py-4 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => setDetailDept(dept)}
                          className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition"
                          title="View Department Details"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleOpenEdit(dept)}
                          className="p-1.5 text-slate-400 hover:text-indigo-400 hover:bg-slate-800 rounded-lg transition"
                          title="Edit Department"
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
            No departments found. Click "Add Department" to create one.
          </div>
        )}
      </div>

      {/* Confirmation Dialog for Status Toggle */}
      {confirmToggleDept && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl relative">
            <h3 className="text-lg font-bold text-white mb-2">
              {confirmToggleDept.status === DepartmentStatus.ACTIVE
                ? 'Deactivate Department?'
                : 'Reactivate Department?'}
            </h3>
            <p className="text-sm text-slate-300 mb-4">
              {confirmToggleDept.status === DepartmentStatus.ACTIVE ? (
                <>
                  Are you sure you want to deactivate{' '}
                  <span className="font-semibold text-white">
                    {confirmToggleDept.name} ({confirmToggleDept.code})
                  </span>
                  ? This will prevent new branches and teachers from being assigned to this department.
                </>
              ) : (
                <>
                  Reactivating{' '}
                  <span className="font-semibold text-white">
                    {confirmToggleDept.name} ({confirmToggleDept.code})
                  </span>{' '}
                  will make it available again for branches and teacher appointments.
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
                onClick={() => setConfirmToggleDept(null)}
                className="px-4 py-2 rounded-xl text-sm font-medium text-slate-400 hover:text-white hover:bg-slate-800 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmStatusToggle}
                disabled={settingStatus}
                className={`px-4 py-2 rounded-xl text-sm font-medium text-white transition flex items-center gap-2 ${
                  confirmToggleDept.status === DepartmentStatus.ACTIVE
                    ? 'bg-rose-600 hover:bg-rose-500'
                    : 'bg-emerald-600 hover:bg-emerald-500'
                }`}
              >
                {settingStatus && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {confirmToggleDept.status === DepartmentStatus.ACTIVE
                    ? 'Confirm Deactivation'
                    : 'Confirm Reactivation'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Department Detail Drawer / Modal */}
      {detailDept && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl relative max-h-[85vh] overflow-y-auto">
            <button
              onClick={() => setDetailDept(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
                <Building2 className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">{detailDept.name}</h2>
                <span className="font-mono text-xs px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                  {detailDept.code}
                </span>
              </div>
            </div>

            <div className="space-y-4 pt-2 border-t border-slate-800">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800/80">
                  <span className="text-slate-400 block mb-1">Status</span>
                  <span className={`font-semibold ${detailDept.status === DepartmentStatus.ACTIVE ? 'text-emerald-400' : 'text-slate-400'}`}>
                    {detailDept.status}
                  </span>
                </div>
                <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800/80">
                  <span className="text-slate-400 block mb-1">Created Date</span>
                  <span className="text-slate-200 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    {new Date(detailDept.createdAt).toLocaleDateString()}
                  </span>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <GraduationCap className="w-4 h-4 text-indigo-400" />
                  <span>Linked Batches ({deptBatchesData?.items?.length ?? 0})</span>
                </h3>
                {deptBatchesData?.items?.length ? (
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {deptBatchesData.items.map((b) => (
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
                    No batches assigned to this department yet.
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    handleOpenEdit(detailDept);
                    setDetailDept(null);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl shadow-md transition cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>Edit Department</span>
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
              {editingDept ? 'Edit Department' : 'Add New Department'}
            </h2>
            <p className="text-xs text-slate-400 mb-5">
              Departments represent academic disciplines and manage branches, faculty, and syllabi.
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
                  Department Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Computer Science and Engineering"
                  className="w-full px-3.5 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                  Department Code
                </label>
                <input
                  type="text"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="e.g. CSE"
                  className="w-full px-3.5 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-slate-100 font-mono placeholder-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                />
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
                  <span>{editingDept ? 'Save Changes' : 'Create Department'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
