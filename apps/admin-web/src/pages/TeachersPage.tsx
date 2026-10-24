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
  Building2,
} from 'lucide-react';
import {
  useGetTeachersQuery,
  useGetDepartmentsQuery,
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
  const [departmentFilter, setDepartmentFilter] = useState<string>('');
  const [missingDeptOnly, setMissingDeptOnly] = useState(false);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [detailTeacher, setDetailTeacher] = useState<TeacherResponse | null>(null);
  const [editingTeacher, setEditingTeacher] = useState<TeacherResponse | null>(null);

  // Form states
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [shortCode, setShortCode] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [phone, setPhone] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [tempPassword, setTempPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Status toggle confirmation
  const [confirmToggleTeacher, setConfirmToggleTeacher] = useState<TeacherResponse | null>(null);
  const [toggleError, setToggleError] = useState<string | null>(null);

  // Credentials Reset confirmation & display modals
  const [confirmResetTeacher, setConfirmResetTeacher] = useState<TeacherResponse | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);
  const [credModal, setCredModal] = useState<{
    isOpen: boolean;
    teacherName: string;
    email: string;
    temporaryPassword?: string;
  }>({ isOpen: false, teacherName: '', email: '' });
  const [copied, setCopied] = useState(false);

  const [page, setPage] = useState(1);
  const pageSize = 15;

  const { data: deptsData } = useGetDepartmentsQuery({ pageSize: 100 });

  const { data, isLoading } = useGetTeachersQuery({
    search: search || undefined,
    status: (statusFilter as UserStatus) || undefined,
    departmentId: departmentFilter || undefined,
    missingDepartment: missingDeptOnly || undefined,
    page,
    pageSize,
  });

  const totalPages = Math.ceil((data?.total || 0) / pageSize);

  const [createTeacher, { isLoading: creating }] = useCreateTeacherMutation();
  const [updateTeacher, { isLoading: updating }] = useUpdateTeacherMutation();
  const [setStatus, { isLoading: settingStatus }] = useSetTeacherStatusMutation();
  const [provisionTeacher, { isLoading: provisioning }] = useProvisionTeacherMutation();
  const [resetCredentials, { isLoading: resetting }] = useResetTeacherCredentialsMutation();

  const handleOpenCreate = () => {
    setEditingTeacher(null);
    setName('');
    setEmail('');
    setShortCode('');
    setEmployeeId('');
    setPhone('');
    setDepartmentId(deptsData?.items?.[0]?.id || '');
    setTempPassword('');
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (t: TeacherResponse) => {
    setEditingTeacher(t);
    setName(t.name);
    setEmail(t.email);
    setShortCode(t.shortCode || '');
    setEmployeeId(t.employeeId || '');
    setPhone(t.phone || '');
    setDepartmentId(t.departmentId || '');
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

    if (!editingTeacher && !departmentId) {
      setErrorMsg('Department is required for new teachers.');
      return;
    }

    try {
      if (editingTeacher) {
        await updateTeacher({
          id: editingTeacher.id,
          name: name.trim(),
          email: email.trim().toLowerCase(),
          shortCode: shortCode.trim().toUpperCase() || undefined,
          employeeId: employeeId.trim() || undefined,
          phone: phone.trim() || undefined,
          departmentId: departmentId || undefined,
        }).unwrap();
        if (detailTeacher && detailTeacher.id === editingTeacher.id) {
          setDetailTeacher({
            ...detailTeacher,
            name: name.trim(),
            email: email.trim().toLowerCase(),
            shortCode: shortCode.trim().toUpperCase() || undefined,
            employeeId: employeeId.trim() || undefined,
            phone: phone.trim() || undefined,
            departmentId: departmentId || undefined,
          });
        }
        handleClose();
      } else {
        const res = await createTeacher({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          shortCode: shortCode.trim().toUpperCase() || undefined,
          employeeId: employeeId.trim() || undefined,
          phone: phone.trim() || undefined,
          departmentId: departmentId,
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

  const handleConfirmStatusToggle = async () => {
    if (!confirmToggleTeacher) return;
    setToggleError(null);

    const nextStatus =
      confirmToggleTeacher.status === UserStatus.ACTIVE ? UserStatus.INACTIVE : UserStatus.ACTIVE;

    try {
      await setStatus({ id: confirmToggleTeacher.id, status: nextStatus }).unwrap();
      setConfirmToggleTeacher(null);
      if (detailTeacher && detailTeacher.id === confirmToggleTeacher.id) {
        setDetailTeacher({ ...detailTeacher, status: nextStatus });
      }
    } catch (err: any) {
      setToggleError(
        err?.data?.message ||
          'Failed to update teacher status. Active timetables or lectures may be assigned to this teacher.',
      );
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

  const handleInitiateReset = (teacher: TeacherResponse) => {
    setResetError(null);
    setConfirmResetTeacher(teacher);
  };

  const handleConfirmReset = async () => {
    if (!confirmResetTeacher) return;
    setResetError(null);
    try {
      const res = await resetCredentials({ id: confirmResetTeacher.id }).unwrap();
      const teacherName = res.teacher.name;
      const email = res.teacher.email;
      const temporaryPassword = res.temporaryPassword;
      setConfirmResetTeacher(null);
      setCredModal({
        isOpen: true,
        teacherName,
        email,
        temporaryPassword,
      });
    } catch (err: any) {
      setResetError(err?.data?.message || err?.message || 'Password reset failed');
    }
  };

  const handleCopyPassword = () => {
    if (credModal.temporaryPassword) {
      navigator.clipboard.writeText(credModal.temporaryPassword);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const deptMap = new Map(deptsData?.items?.map((d) => [d.id, d]) || []);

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
            Manage academic instructors, departmental appointments, credentials, and authentication profiles.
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
        <div className="relative flex-1 min-w-[240px] max-w-md">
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

        {/* Department Filter */}
        <select
          value={departmentFilter}
          onChange={(e) => {
            setDepartmentFilter(e.target.value);
            if (e.target.value) setMissingDeptOnly(false);
            setPage(1);
          }}
          disabled={missingDeptOnly}
          className="px-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 disabled:opacity-50"
        >
          <option value="">All Departments</option>
          {deptsData?.items?.map((d) => (
            <option key={d.id} value={d.id}>
              {d.code} — {d.name}
            </option>
          ))}
        </select>

        {/* Missing Dept Toggle */}
        <button
          type="button"
          onClick={() => {
            setMissingDeptOnly(!missingDeptOnly);
            if (!missingDeptOnly) setDepartmentFilter('');
            setPage(1);
          }}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer flex items-center gap-1.5 ${
            missingDeptOnly
              ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
              : 'bg-slate-950 text-slate-400 hover:text-slate-200 border-slate-700/80'
          }`}
        >
          <AlertCircle className="w-3.5 h-3.5" />
          <span>Missing Dept</span>
        </button>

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
                  <th className="px-6 py-3.5 font-semibold">Department</th>
                  <th className="px-6 py-3.5 font-semibold">Email</th>
                  <th className="px-6 py-3.5 font-semibold">Employee ID</th>
                  <th className="px-6 py-3.5 font-semibold">Status</th>
                  <th className="px-6 py-3.5 font-semibold">Provisioning</th>
                  <th className="px-6 py-3.5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {data.items.map((t) => {
                  const dept = t.departmentId ? deptMap.get(t.departmentId) : null;
                  const deptDisplay = dept ? `${dept.code}` : null;

                  return (
                    <tr
                      key={t.id}
                      className="hover:bg-slate-800/30 transition cursor-pointer"
                      onClick={() => setDetailTeacher(t)}
                    >
                      <td className="px-6 py-4 font-semibold text-slate-100 flex items-center gap-2">
                        <UserCheck className="w-4 h-4 text-indigo-400 shrink-0" />
                        <span>{t.name}</span>
                        {t.shortCode && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-purple-500/20 text-purple-300 border border-purple-500/30">
                            {t.shortCode}
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        {deptDisplay ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-indigo-500/10 text-indigo-300 border border-indigo-500/20">
                            <Building2 className="w-3 h-3 text-indigo-400" />
                            <span>{deptDisplay}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-amber-500/10 text-amber-400 border border-amber-500/20">
                            <AlertCircle className="w-3 h-3" />
                            <span>Unassigned</span>
                          </span>
                        )}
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
                          onClick={() => {
                            setToggleError(null);
                            setConfirmToggleTeacher(t);
                          }}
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
                            type="button"
                            onClick={() => handleInitiateReset(t)}
                            disabled={resetting}
                            className="p-1.5 text-slate-400 hover:text-amber-400 hover:bg-slate-800 rounded-lg transition cursor-pointer"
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
                  );
                })}
              </tbody>
            </table>
            {totalPages > 1 && (
              <div className="flex items-center justify-between px-6 py-4 border-t border-slate-800 text-xs text-slate-400">
                <span>
                  Page {page} of {totalPages} ({data?.total || 0} total)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-white transition"
                  >
                    Previous
                  </button>
                  <button
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-white transition"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="py-16 text-center text-slate-500 text-sm">
            No faculty members found for this selection. Click "Add Teacher" to onboard one.
          </div>
        )}
      </div>

      {/* Confirmation Dialog for Status Toggle */}
      {confirmToggleTeacher && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl relative">
            <h3 className="text-lg font-bold text-white mb-2">
              {confirmToggleTeacher.status === UserStatus.ACTIVE
                ? 'Deactivate Teacher?'
                : 'Reactivate Teacher?'}
            </h3>
            <p className="text-sm text-slate-300 mb-4">
              {confirmToggleTeacher.status === UserStatus.ACTIVE ? (
                <>
                  Are you sure you want to deactivate{' '}
                  <span className="font-semibold text-white">{confirmToggleTeacher.name}</span>?
                  This will suspend their access and prevent scheduling in new timetable slots.
                </>
              ) : (
                <>
                  Reactivating{' '}
                  <span className="font-semibold text-white">{confirmToggleTeacher.name}</span> will
                  restore their access and availability for scheduling.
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
                onClick={() => setConfirmToggleTeacher(null)}
                className="px-4 py-2 rounded-xl text-sm font-medium text-slate-400 hover:text-white hover:bg-slate-800 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmStatusToggle}
                disabled={settingStatus}
                className={`px-4 py-2 rounded-xl text-sm font-medium text-white transition flex items-center gap-2 ${
                  confirmToggleTeacher.status === UserStatus.ACTIVE
                    ? 'bg-rose-600 hover:bg-rose-500'
                    : 'bg-emerald-600 hover:bg-emerald-500'
                }`}
              >
                {settingStatus && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {confirmToggleTeacher.status === UserStatus.ACTIVE
                    ? 'Confirm Deactivation'
                    : 'Confirm Reactivation'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Credentials Confirmation Modal */}
      {confirmResetTeacher && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl relative">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 shrink-0">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-white">Reset Credentials?</h3>
                <p className="text-xs text-slate-400">{confirmResetTeacher.name} ({confirmResetTeacher.email})</p>
              </div>
            </div>
            <p className="text-sm text-slate-300 mb-4">
              Are you sure you want to reset credentials for faculty member{' '}
              <span className="font-semibold text-white">{confirmResetTeacher.name}</span>?
              A new temporary password will be generated. The user will be required to change their password on next sign-in.
            </p>

            {resetError && (
              <div className="p-3 mb-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{resetError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setConfirmResetTeacher(null);
                  setResetError(null);
                }}
                disabled={resetting}
                className="px-4 py-2 rounded-xl text-sm font-medium text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReset}
                disabled={resetting}
                className="px-4 py-2 rounded-xl text-sm font-medium text-white bg-amber-600 hover:bg-amber-500 transition flex items-center gap-2 cursor-pointer shadow-lg shadow-amber-900/30"
              >
                {resetting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Confirm Reset</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Detail Drawer */}
      {detailTeacher && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl relative max-h-[85vh] overflow-y-auto">
            <button
              onClick={() => setDetailTeacher(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
                <UserCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">{detailTeacher.name}</h2>
                <span className="text-xs text-slate-400">{detailTeacher.email}</span>
              </div>
            </div>

            <div className="space-y-4 pt-2 border-t border-slate-800 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800/80">
                  <span className="text-slate-400 block mb-1">Department</span>
                  <span className="font-semibold text-slate-200">
                    {detailTeacher.departmentId
                      ? deptMap.get(detailTeacher.departmentId)?.name || detailTeacher.departmentId
                      : 'Unassigned'}
                  </span>
                </div>
                <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800/80">
                  <span className="text-slate-400 block mb-1">Employee ID</span>
                  <span className="font-mono text-slate-200">
                    {detailTeacher.employeeId || '—'}
                  </span>
                </div>
                <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800/80">
                  <span className="text-slate-400 block mb-1">Status</span>
                  <span className={`font-semibold ${detailTeacher.status === UserStatus.ACTIVE ? 'text-emerald-400' : 'text-slate-400'}`}>
                    {detailTeacher.status}
                  </span>
                </div>
                <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800/80">
                  <span className="text-slate-400 block mb-1">Phone</span>
                  <span className="text-slate-200">{detailTeacher.phone || '—'}</span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    handleInitiateReset(detailTeacher);
                  }}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-amber-400 hover:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/20 rounded-xl transition cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Reset Credentials</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleOpenEdit(detailTeacher);
                    setDetailTeacher(null);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl shadow-md transition cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>Edit Teacher</span>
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
              Faculty profile details, department appointment, and login identity.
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
                  Full Name <span className="text-rose-400">*</span>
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
                  Email Address <span className="text-rose-400">*</span>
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

              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                  Academic Department {!editingTeacher && <span className="text-rose-400">*</span>}
                </label>
                <select
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  className="w-full px-3.5 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                  required={!editingTeacher}
                >
                  <option value="">{editingTeacher ? 'Unassigned / Select Department...' : 'Select Department...'}</option>
                  {deptsData?.items?.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.code} — {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                    Initials / Short Code
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    value={shortCode}
                    onChange={(e) => setShortCode(e.target.value.toUpperCase())}
                    placeholder="e.g. SR"
                    className="w-full px-3.5 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-slate-100 font-mono text-sm uppercase focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                  />
                </div>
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
