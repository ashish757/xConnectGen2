import React, { useState } from 'react';
import {
  UserCheck,
  Plus,
  Search,
  Edit2,
  Eye,
  KeyRound,
  UserPlus,
  Loader2,
  AlertCircle,
  X,
  CheckCircle2,
  XCircle,
  Copy,
  Check,
  Phone,
  ShieldCheck,
  Calendar,
} from 'lucide-react';
import {
  useGetTeachersQuery,
  useCreateTeacherMutation,
  useUpdateTeacherMutation,
  useSetTeacherStatusMutation,
  useProvisionTeacherMutation,
  useResetTeacherCredentialsMutation,
} from '../api/apiSlice';
import {
  UserStatus,
  ProvisioningStatus,
  type TeacherResponse,
} from '@xconnect/contracts';

export const TeachersPage: React.FC = () => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<UserStatus | ''>('');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [detailTeacher, setDetailTeacher] = useState<TeacherResponse | null>(null);
  const [editingTeacher, setEditingTeacher] = useState<TeacherResponse | null>(null);

  // Form states
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [phone, setPhone] = useState('');
  const [tempPassword, setTempPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Credentials Reset / Provision display modal
  const [credModal, setCredModal] = useState<{
    isOpen: boolean;
    teacherName: string;
    email: string;
    temporaryPassword?: string;
  }>({ isOpen: false, teacherName: '', email: '' });
  const [copied, setCopied] = useState(false);

  const [page, setPage] = useState(1);
  const pageSize = 15;

  const { data, isLoading } = useGetTeachersQuery({
    search: search || undefined,
    status: (statusFilter as UserStatus) || undefined,
    page,
    pageSize,
  });

  const totalPages = Math.ceil((data?.total || 0) / pageSize);

  const [createTeacher, { isLoading: creating }] = useCreateTeacherMutation();
  const [updateTeacher, { isLoading: updating }] = useUpdateTeacherMutation();
  const [setStatus] = useSetTeacherStatusMutation();
  const [provisionTeacher, { isLoading: provisioning }] = useProvisionTeacherMutation();
  const [resetCredentials, { isLoading: resetting }] = useResetTeacherCredentialsMutation();

  const handleOpenCreate = () => {
    setEditingTeacher(null);
    setName('');
    setEmail('');
    setEmployeeId('');
    setPhone('');
    setTempPassword('');
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (t: TeacherResponse) => {
    setEditingTeacher(t);
    setName(t.name);
    setEmail(t.email);
    setEmployeeId(t.employeeId || '');
    setPhone(t.phone || '');
    setTempPassword('');
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const handleClose = () => {
    setIsModalOpen(false);
    setEditingTeacher(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    try {
      if (editingTeacher) {
        await updateTeacher({
          id: editingTeacher.id,
          name: name.trim(),
          email: email.trim().toLowerCase(),
          employeeId: employeeId.trim() || null,
          phone: phone.trim() || null,
        }).unwrap();
        if (detailTeacher && detailTeacher.id === editingTeacher.id) {
          setDetailTeacher({
            ...detailTeacher,
            name: name.trim(),
            email: email.trim().toLowerCase(),
            employeeId: employeeId.trim() || null,
            phone: phone.trim() || null,
          });
        }
        handleClose();
      } else {
        const res = await createTeacher({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          employeeId: employeeId.trim() || null,
          phone: phone.trim() || null,
          status: UserStatus.ACTIVE,
          temporaryPassword: tempPassword.trim() || undefined,
        }).unwrap();
        handleClose();

        if (res.temporaryPassword) {
          setCredModal({
            isOpen: true,
            teacherName: res.teacher.name,
            email: res.teacher.email,
            temporaryPassword: res.temporaryPassword,
          });
        }
      }
    } catch (err: any) {
      setErrorMsg(err?.data?.message || err?.data?.code || 'Operation failed');
    }
  };

  const handleToggleStatus = async (teacher: TeacherResponse) => {
    const nextStatus =
      teacher.status === UserStatus.ACTIVE ? UserStatus.INACTIVE : UserStatus.ACTIVE;
    await setStatus({ id: teacher.id, status: nextStatus });
    if (detailTeacher && detailTeacher.id === teacher.id) {
      setDetailTeacher({ ...detailTeacher, status: nextStatus });
    }
  };

  const handleProvision = async (teacher: TeacherResponse) => {
    try {
      await provisionTeacher({ id: teacher.id }).unwrap();
      if (detailTeacher && detailTeacher.id === teacher.id) {
        setDetailTeacher({ ...detailTeacher, provisioningStatus: ProvisioningStatus.PROVISIONED });
      }
    } catch (err: any) {
      alert(err?.data?.message || 'Provisioning failed');
    }
  };

  const handleResetCreds = async (teacher: TeacherResponse) => {
    if (!confirm(`Reset credentials for faculty member ${teacher.name}? A new temporary password will be generated.`)) {
      return;
    }
    try {
      const res = await resetCredentials({ id: teacher.id }).unwrap();
      setCredModal({
        isOpen: true,
        teacherName: res.teacher.name,
        email: res.teacher.email,
        temporaryPassword: res.temporaryPassword,
      });
    } catch (err: any) {
      alert(err?.data?.message || 'Password reset failed');
    }
  };

  const handleCopyPassword = () => {
    if (credModal.temporaryPassword) {
      navigator.clipboard.writeText(credModal.temporaryPassword);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2.5">
            <UserCheck className="w-6 h-6 text-indigo-400" />
            <span>Faculty & Teachers Directory</span>
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Manage academic instructors, view credentials, provision auth identities, and update details.
          </p>
        </div>
        <button
          onClick={handleOpenCreate}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium transition shadow-lg shadow-indigo-600/25 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Teacher</span>
        </button>
      </div>

      {/* Filter / Search Bar */}
      <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800/80 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by name, email, or employee ID..."
            className="w-full pl-9 pr-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          />
        </div>

        <div>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as UserStatus);
              setPage(1);
            }}
            className="px-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          >
            <option value="">All Statuses</option>
            <option value={UserStatus.ACTIVE}>Active Only</option>
            <option value={UserStatus.INACTIVE}>Inactive Only</option>
          </select>
        </div>
      </div>

      {/* Teachers Table */}
      <div className="rounded-2xl bg-slate-900/60 border border-slate-800/80 overflow-hidden">
        {isLoading ? (
          <div className="py-16 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
            <span>Loading teachers...</span>
          </div>
        ) : data?.items?.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-300">
              <thead className="text-xs uppercase bg-slate-950/60 text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-6 py-3.5 font-semibold">Teacher Name</th>
                  <th className="px-6 py-3.5 font-semibold">Email</th>
                  <th className="px-6 py-3.5 font-semibold">Employee ID</th>
                  <th className="px-6 py-3.5 font-semibold">Status</th>
                  <th className="px-6 py-3.5 font-semibold">Provisioning</th>
                  <th className="px-6 py-3.5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {data.items.map((t) => (
                  <tr
                    key={t.id}
                    className="hover:bg-slate-800/30 transition cursor-pointer"
                    onClick={() => setDetailTeacher(t)}
                  >
                    <td className="px-6 py-4 font-semibold text-slate-100 flex items-center gap-2">
                      <UserCheck className="w-4 h-4 text-indigo-400 shrink-0" />
                      <span>{t.name}</span>
                    </td>
                    <td className="px-6 py-4 text-slate-300 font-mono text-xs">{t.email}</td>
                    <td className="px-6 py-4 text-slate-400 text-xs">
                      {t.employeeId ? (
                        <span className="font-mono">{t.employeeId}</span>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>
                    <td className="px-6 py-4" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => handleToggleStatus(t)}
                        title="Click to toggle status"
                        className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full font-medium transition cursor-pointer ${
                          t.status === UserStatus.ACTIVE
                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20'
                            : 'bg-slate-800 text-slate-400 border border-slate-700 hover:bg-slate-750'
                        }`}
                      >
                        {t.status === UserStatus.ACTIVE ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5" />
                        )}
                        <span>{t.status}</span>
                      </button>
                    </td>
                    <td className="px-6 py-4" onClick={(e) => e.stopPropagation()}>
                      {t.provisioningStatus === ProvisioningStatus.PROVISIONED ? (
                        <span className="inline-flex items-center gap-1 text-xs px-2.5 py-0.5 rounded-full font-medium bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                          Provisioned
                        </span>
                      ) : (
                        <button
                          onClick={() => handleProvision(t)}
                          disabled={provisioning}
                          className="inline-flex items-center gap-1 text-xs px-2.5 py-0.5 rounded-full font-medium bg-amber-500/10 text-amber-400 border border-amber-500/20 hover:bg-amber-500/20 cursor-pointer"
                        >
                          <UserPlus className="w-3 h-3" />
                          <span>Provision</span>
                        </button>
                      )}
                    </td>
                    <td className="px-6 py-4 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => setDetailTeacher(t)}
                          className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition"
                          title="View Teacher Details"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleResetCreds(t)}
                          disabled={resetting}
                          className="p-1.5 text-slate-400 hover:text-amber-400 hover:bg-slate-800 rounded-lg transition"
                          title="Reset Credentials"
                        >
                          <KeyRound className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleOpenEdit(t)}
                          className="p-1.5 text-slate-400 hover:text-indigo-400 hover:bg-slate-800 rounded-lg transition"
                          title="Edit Profile"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {totalPages > 1 && (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-6 py-4 border-t border-slate-800/80 text-xs text-slate-400 bg-slate-950/40">
                <span>
                  Showing {((page - 1) * pageSize) + 1} to {Math.min(page * pageSize, data?.total || 0)} of {data?.total || 0} faculty
                </span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page <= 1}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-700 transition cursor-pointer"
                  >
                    Previous
                  </button>
                  <span className="px-2 font-medium text-slate-300">
                    Page {page} of {totalPages}
                  </span>
                  <button
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    disabled={page >= totalPages}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-700 transition cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="py-16 text-center text-slate-500 text-sm">
            No faculty members found.
          </div>
        )}
      </div>

      {/* Teacher Detail Drawer / Modal */}
      {detailTeacher && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl relative max-h-[85vh] overflow-y-auto">
            <button
              onClick={() => setDetailTeacher(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center justify-between mb-4 pr-6">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-white">{detailTeacher.name}</h2>
                  <p className="text-xs text-slate-400">{detailTeacher.email}</p>
                </div>
              </div>
              <span
                className={`text-xs px-2.5 py-0.5 rounded-full font-medium ${
                  detailTeacher.status === UserStatus.ACTIVE
                    ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                    : 'bg-slate-800 text-slate-400 border border-slate-700'
                }`}
              >
                {detailTeacher.status}
              </span>
            </div>

            <div className="space-y-4 pt-3 border-t border-slate-800">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800/80">
                  <span className="text-slate-400 block mb-1">Employee ID</span>
                  <span className="font-mono text-slate-200">
                    {detailTeacher.employeeId || 'Not Set'}
                  </span>
                </div>
                <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800/80">
                  <span className="text-slate-400 block mb-1">Phone Number</span>
                  <span className="text-slate-200 flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                    {detailTeacher.phone || 'Not Set'}
                  </span>
                </div>
                <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800/80">
                  <span className="text-slate-400 block mb-1">Provisioning</span>
                  <span className="text-cyan-400 font-semibold flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {detailTeacher.provisioningStatus}
                  </span>
                </div>
                <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800/80">
                  <span className="text-slate-400 block mb-1">Created Date</span>
                  <span className="text-slate-200 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    {new Date(detailTeacher.createdAt).toLocaleDateString()}
                  </span>
                </div>
              </div>

              <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800/80 text-xs">
                <span className="text-slate-400 block mb-1">User Identifier (Auth UUID)</span>
                <span className="font-mono text-slate-300 break-all">{detailTeacher.id}</span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-slate-800">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggleStatus(detailTeacher)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-xl transition cursor-pointer"
                  >
                    Toggle {detailTeacher.status === UserStatus.ACTIVE ? 'Inactive' : 'Active'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleResetCreds(detailTeacher)}
                    disabled={resetting}
                    className="px-3 py-1.5 text-xs font-medium text-amber-400 hover:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 rounded-xl transition cursor-pointer"
                  >
                    Reset Password
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    handleOpenEdit(detailTeacher);
                    setDetailTeacher(null);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl shadow-md transition cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>Edit Profile</span>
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
              {editingTeacher ? 'Edit Teacher' : 'Add New Teacher'}
            </h2>
            <p className="text-xs text-slate-400 mb-5">
              Enter academic credentials and contact details.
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
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Dr. Alan Turing"
                  className="w-full px-3.5 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="e.g. turing@college.edu"
                  className="w-full px-3.5 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                    Employee ID
                  </label>
                  <input
                    type="text"
                    value={employeeId}
                    onChange={(e) => setEmployeeId(e.target.value)}
                    placeholder="e.g. FAC-001"
                    className="w-full px-3.5 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-slate-100 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                    Phone
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+1 555-0100"
                    className="w-full px-3.5 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                  />
                </div>
              </div>

              {!editingTeacher && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                    Temporary Password (Optional)
                  </label>
                  <input
                    type="password"
                    value={tempPassword}
                    onChange={(e) => setTempPassword(e.target.value)}
                    placeholder="Leave blank to auto-generate"
                    className="w-full px-3.5 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                  />
                </div>
              )}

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
                  <span>{editingTeacher ? 'Save Changes' : 'Create Teacher'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Credentials Issued Modal */}
      {credModal.isOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-amber-500/30 rounded-2xl p-6 shadow-2xl relative">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center mb-3">
              <KeyRound className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-bold text-white mb-1">
              Temporary Credentials Issued
            </h2>
            <p className="text-xs text-slate-400 mb-4">
              Share these credentials securely with <strong>{credModal.teacherName}</strong> ({credModal.email}). The user will be required to change their password on first sign-in.
            </p>

            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between mb-5">
              <span className="font-mono text-sm text-amber-300 font-semibold tracking-wider">
                {credModal.temporaryPassword}
              </span>
              <button
                onClick={handleCopyPassword}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 transition cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            <div className="flex justify-end">
              <button
                onClick={() => setCredModal({ isOpen: false, teacherName: '', email: '' })}
                className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl transition cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
