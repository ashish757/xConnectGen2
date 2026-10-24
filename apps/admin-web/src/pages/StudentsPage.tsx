import React, { useState } from 'react';
import {
  Users,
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
  GraduationCap,
  Mail,
  Phone,
  ShieldCheck,
  Calendar,
  Copy,
  Check,
} from 'lucide-react';
import {
  useGetStudentsQuery,
  useGetBatchesQuery,
  useCreateStudentMutation,
  useUpdateStudentMutation,
  useSetStudentStatusMutation,
  useProvisionStudentMutation,
  useResetStudentCredentialsMutation,
} from '../api/apiSlice';
import {
  UserStatus,
  SubGroup,
  ProvisioningStatus,
  formatAcademicYear,
  type StudentResponse,
} from '@xconnect/contracts';

export const StudentsPage: React.FC = () => {
  const [search, setSearch] = useState('');
  const [batchFilter, setBatchFilter] = useState('');
  const [subGroupFilter, setSubGroupFilter] = useState<SubGroup | ''>('');
  const [statusFilter, setStatusFilter] = useState<UserStatus | ''>('');

  const [page, setPage] = useState(1);
  const pageSize = 20;

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [detailStudent, setDetailStudent] = useState<StudentResponse | null>(null);
  const [editingStudent, setEditingStudent] = useState<StudentResponse | null>(null);

  // Credentials Reset confirmation & display modals
  const [confirmResetStudent, setConfirmResetStudent] = useState<StudentResponse | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);
  const [credModal, setCredModal] = useState<{
    isOpen: boolean;
    studentName: string;
    admissionNumber: string;
    defaultPassword?: string;
  }>({ isOpen: false, studentName: '', admissionNumber: '' });
  const [copied, setCopied] = useState(false);

  // Form states
  const [admissionNumber, setAdmissionNumber] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [collegeEmail, setCollegeEmail] = useState('');
  const [batchId, setBatchId] = useState('');
  const [subGroup, setSubGroup] = useState<SubGroup | ''>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: batchesData } = useGetBatchesQuery({ pageSize: 100 });
  const { data: studentsData, isLoading } = useGetStudentsQuery({
    search: search || undefined,
    batchId: batchFilter || undefined,
    subGroup: (subGroupFilter as SubGroup) || undefined,
    status: (statusFilter as UserStatus) || undefined,
    page,
    pageSize,
  });

  const totalPages = Math.ceil((studentsData?.total || 0) / pageSize);

  const [createStudent, { isLoading: creating }] = useCreateStudentMutation();
  const [updateStudent, { isLoading: updating }] = useUpdateStudentMutation();
  const [setStatus] = useSetStudentStatusMutation();
  const [provisionStudent, { isLoading: provisioning }] = useProvisionStudentMutation();
  const [resetCredentials, { isLoading: resetting }] = useResetStudentCredentialsMutation();

  const handleOpenCreate = () => {
    setEditingStudent(null);
    setAdmissionNumber('');
    setName('');
    setPhone('');
    setCollegeEmail('');
    setBatchId(batchesData?.items?.[0]?.id || '');
    setSubGroup('');
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (s: StudentResponse) => {
    setEditingStudent(s);
    setAdmissionNumber(s.admissionNumber);
    setName(s.name);
    setPhone(s.phone);
    setCollegeEmail(s.collegeEmail);
    setBatchId(s.batchId);
    setSubGroup(s.subGroup || '');
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const handleClose = () => {
    setIsModalOpen(false);
    setEditingStudent(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    try {
      if (editingStudent) {
        await updateStudent({
          id: editingStudent.id,
          admissionNumber: admissionNumber.trim().toUpperCase(),
          name: name.trim(),
          phone: phone.trim(),
          collegeEmail: collegeEmail.trim().toLowerCase(),
          batchId,
          subGroup: (subGroup as SubGroup) || null,
        }).unwrap();
        if (detailStudent && detailStudent.id === editingStudent.id) {
          setDetailStudent({
            ...detailStudent,
            admissionNumber: admissionNumber.trim().toUpperCase(),
            name: name.trim(),
            phone: phone.trim(),
            collegeEmail: collegeEmail.trim().toLowerCase(),
            batchId,
            subGroup: (subGroup as SubGroup) || null,
          });
        }
      } else {
        await createStudent({
          admissionNumber: admissionNumber.trim().toUpperCase(),
          name: name.trim(),
          phone: phone.trim(),
          collegeEmail: collegeEmail.trim().toLowerCase(),
          batchId,
          subGroup: (subGroup as SubGroup) || null,
          status: UserStatus.ACTIVE,
        }).unwrap();
      }
      handleClose();
    } catch (err: any) {
      setErrorMsg(err?.data?.message || err?.data?.code || 'Operation failed');
    }
  };

  const handleToggleStatus = async (student: StudentResponse) => {
    const nextStatus =
      student.status === UserStatus.ACTIVE ? UserStatus.INACTIVE : UserStatus.ACTIVE;
    await setStatus({ id: student.id, status: nextStatus });
    if (detailStudent && detailStudent.id === student.id) {
      setDetailStudent({ ...detailStudent, status: nextStatus });
    }
  };

  const handleProvision = async (student: StudentResponse) => {
    try {
      await provisionStudent({ id: student.id }).unwrap();
      if (detailStudent && detailStudent.id === student.id) {
        setDetailStudent({ ...detailStudent, provisioningStatus: ProvisioningStatus.PROVISIONED });
      }
      alert(`Student ${student.name} provisioned successfully.`);
    } catch (err: any) {
      alert(err?.data?.message || 'Provisioning failed');
    }
  };

  const handleInitiateReset = (student: StudentResponse) => {
    setResetError(null);
    setConfirmResetStudent(student);
  };

  const handleConfirmReset = async () => {
    if (!confirmResetStudent) return;
    setResetError(null);
    try {
      await resetCredentials({ id: confirmResetStudent.id }).unwrap();
      const last10 = confirmResetStudent.phone.replace(/\D/g, '').slice(-10);
      const studentName = confirmResetStudent.name;
      const admissionNumber = confirmResetStudent.admissionNumber;
      setConfirmResetStudent(null);
      setCredModal({
        isOpen: true,
        studentName,
        admissionNumber,
        defaultPassword: last10,
      });
    } catch (err: any) {
      setResetError(err?.data?.message || err?.message || 'Password reset failed');
    }
  };

  const handleCopyPassword = () => {
    if (credModal.defaultPassword) {
      navigator.clipboard.writeText(credModal.defaultPassword);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const batchMap = new Map(batchesData?.items?.map((b) => [b.id, b]) || []);

  return (
    <div className="space-y-6 max-w-7xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2.5">
            <Users className="w-6 h-6 text-indigo-400" />
            <span>Students Roster</span>
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Manage student identities, admission numbers, batch assignments, and subgroups.
          </p>
        </div>
        <button
          onClick={handleOpenCreate}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium transition shadow-lg shadow-indigo-600/25 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Student</span>
        </button>
      </div>

      {/* Filter / Search Bar */}
      <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800/80 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search name, admission #, email..."
            className="w-full pl-9 pr-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          />
        </div>

        <div>
          <select
            value={batchFilter}
            onChange={(e) => {
              setBatchFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          >
            <option value="">All Batches</option>
            {batchesData?.items?.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} ({formatAcademicYear(b.year)})
              </option>
            ))}
          </select>
        </div>

        <div>
          <select
            value={subGroupFilter}
            onChange={(e) => {
              setSubGroupFilter(e.target.value as SubGroup);
              setPage(1);
            }}
            className="px-3 py-1.5 bg-slate-950 border border-slate-700/80 rounded-lg text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          >
            <option value="">All SubGroups</option>
            <option value={SubGroup.G1}>G1</option>
            <option value={SubGroup.G2}>G2</option>
          </select>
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

      {/* Students Table */}
      <div className="rounded-2xl bg-slate-900/60 border border-slate-800/80 overflow-hidden">
        {isLoading ? (
          <div className="py-16 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
            <span>Loading students roster...</span>
          </div>
        ) : studentsData?.items?.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-300">
              <thead className="text-xs uppercase bg-slate-950/60 text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="px-6 py-3.5 font-semibold">Admission #</th>
                  <th className="px-6 py-3.5 font-semibold">Student Name</th>
                  <th className="px-6 py-3.5 font-semibold">Email</th>
                  <th className="px-6 py-3.5 font-semibold">Batch</th>
                  <th className="px-6 py-3.5 font-semibold">Subgroup</th>
                  <th className="px-6 py-3.5 font-semibold">Status</th>
                  <th className="px-6 py-3.5 font-semibold">Provisioning</th>
                  <th className="px-6 py-3.5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {studentsData.items.map((s) => {
                  const batch = batchMap.get(s.batchId);
                  return (
                    <tr
                      key={s.id}
                      className="hover:bg-slate-800/30 transition cursor-pointer"
                      onClick={() => setDetailStudent(s)}
                    >
                      <td className="px-6 py-4 font-mono text-xs font-semibold text-indigo-300">
                        {s.admissionNumber}
                      </td>
                      <td className="px-6 py-4 font-semibold text-slate-100 flex items-center gap-2">
                        <Users className="w-4 h-4 text-indigo-400 shrink-0" />
                        <span>{s.name}</span>
                      </td>
                      <td className="px-6 py-4 text-slate-300 font-mono text-xs">{s.collegeEmail}</td>
                      <td className="px-6 py-4 text-xs font-mono text-slate-300">
                        {batch?.code || s.batchId.slice(0, 8)}
                      </td>
                      <td className="px-6 py-4 text-xs">
                        {s.subGroup ? (
                          <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                            {s.subGroup}
                          </span>
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>
                      <td className="px-6 py-4" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => handleToggleStatus(s)}
                          title="Click to toggle status"
                          className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full font-medium transition cursor-pointer ${
                            s.status === UserStatus.ACTIVE
                              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20'
                              : 'bg-slate-800 text-slate-400 border border-slate-700 hover:bg-slate-750'
                          }`}
                        >
                          {s.status === UserStatus.ACTIVE ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5" />
                          )}
                          <span>{s.status}</span>
                        </button>
                      </td>
                      <td className="px-6 py-4" onClick={(e) => e.stopPropagation()}>
                        {s.provisioningStatus === ProvisioningStatus.PROVISIONED ? (
                          <span className="inline-flex items-center gap-1 text-xs px-2.5 py-0.5 rounded-full font-medium bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                            Provisioned
                          </span>
                        ) : (
                          <button
                            onClick={() => handleProvision(s)}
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
                            onClick={() => setDetailStudent(s)}
                            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition"
                            title="View Student Details"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleInitiateReset(s)}
                            disabled={resetting}
                            className="p-1.5 text-slate-400 hover:text-amber-400 hover:bg-slate-800 rounded-lg transition cursor-pointer"
                            title="Reset Credentials"
                          >
                            <KeyRound className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleOpenEdit(s)}
                            className="p-1.5 text-slate-400 hover:text-indigo-400 hover:bg-slate-800 rounded-lg transition"
                            title="Edit Student"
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
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-6 py-4 border-t border-slate-800/80 text-xs text-slate-400 bg-slate-950/40">
                <span>
                  Showing {((page - 1) * pageSize) + 1} to {Math.min(page * pageSize, studentsData?.total || 0)} of {studentsData?.total || 0} students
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
            No students found matching current filters.
          </div>
        )}
      </div>

      {/* Student Detail Drawer / Modal */}
      {detailStudent && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl relative max-h-[85vh] overflow-y-auto">
            <button
              onClick={() => setDetailStudent(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center justify-between mb-4 pr-6">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-white">{detailStudent.name}</h2>
                  <p className="text-xs text-slate-400 font-mono">{detailStudent.admissionNumber}</p>
                </div>
              </div>
              <span
                className={`text-xs px-2.5 py-0.5 rounded-full font-medium ${
                  detailStudent.status === UserStatus.ACTIVE
                    ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                    : 'bg-slate-800 text-slate-400 border border-slate-700'
                }`}
              >
                {detailStudent.status}
              </span>
            </div>

            <div className="space-y-4 pt-3 border-t border-slate-800">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800/80">
                  <span className="text-slate-400 block mb-1">Batch & Study Year</span>
                  <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                    <GraduationCap className="w-3.5 h-3.5 text-indigo-400" />
                    {batchMap.get(detailStudent.batchId)?.code || 'Unknown'}{' '}
                    {batchMap.get(detailStudent.batchId)?.year
                      ? `(${formatAcademicYear(batchMap.get(detailStudent.batchId)!.year)})`
                      : ''}
                  </span>
                </div>
                <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800/80">
                  <span className="text-slate-400 block mb-1">Sections / Subgroups</span>
                  <div className="flex flex-wrap gap-1 mt-0.5">
                    {detailStudent.sections && detailStudent.sections.length > 0 ? (
                      detailStudent.sections.map((s, idx) => (
                        <span
                          key={idx}
                          className="text-[11px] px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30 font-mono font-semibold"
                        >
                          {s.partition}:{s.code}
                        </span>
                      ))
                    ) : detailStudent.subGroup ? (
                      <span className="font-semibold text-slate-200">G{detailStudent.subGroup}</span>
                    ) : (
                      <span className="text-slate-500 text-xs">None</span>
                    )}
                  </div>
                </div>
                <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800/80">
                  <span className="text-slate-400 block mb-1">College Email</span>
                  <span className="text-slate-200 font-mono flex items-center gap-1.5 truncate">
                    <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">{detailStudent.collegeEmail}</span>
                  </span>
                </div>
                <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800/80">
                  <span className="text-slate-400 block mb-1">Phone</span>
                  <span className="text-slate-200 flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    {detailStudent.phone}
                  </span>
                </div>
                <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800/80">
                  <span className="text-slate-400 block mb-1">Provisioning</span>
                  <span className="text-cyan-400 font-semibold flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {detailStudent.provisioningStatus}
                  </span>
                </div>
                <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800/80">
                  <span className="text-slate-400 block mb-1">Registration Date</span>
                  <span className="text-slate-200 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    {new Date(detailStudent.createdAt).toLocaleDateString()}
                  </span>
                </div>
              </div>

              <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800/80 text-xs">
                <span className="text-slate-400 block mb-1">Student Identifier (Auth UUID)</span>
                <span className="font-mono text-slate-300 break-all">{detailStudent.id}</span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-slate-800">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggleStatus(detailStudent)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-xl transition cursor-pointer"
                  >
                    Toggle {detailStudent.status === UserStatus.ACTIVE ? 'Inactive' : 'Active'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleInitiateReset(detailStudent)}
                    disabled={resetting}
                    className="px-3 py-1.5 text-xs font-medium text-amber-400 hover:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 rounded-xl transition cursor-pointer"
                  >
                    Reset Password
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    handleOpenEdit(detailStudent);
                    setDetailStudent(null);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl shadow-md transition cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>Edit Student</span>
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
              {editingStudent ? 'Edit Student' : 'Add New Student'}
            </h2>
            <p className="text-xs text-slate-400 mb-5">
              Specify academic identity and batch allocation.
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
                  Admission Number
                </label>
                <input
                  type="text"
                  required
                  value={admissionNumber}
                  onChange={(e) => setAdmissionNumber(e.target.value.toUpperCase())}
                  placeholder="e.g. 24BCSE001"
                  className="w-full px-3.5 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-slate-100 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Ada Lovelace"
                  className="w-full px-3.5 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                  College Email
                </label>
                <input
                  type="email"
                  required
                  value={collegeEmail}
                  onChange={(e) => setCollegeEmail(e.target.value)}
                  placeholder="e.g. ada@college.edu"
                  className="w-full px-3.5 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                    Phone
                  </label>
                  <input
                    type="text"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+1 555-0199"
                    className="w-full px-3.5 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                    SubGroup (Optional)
                  </label>
                  <select
                    value={subGroup}
                    onChange={(e) => setSubGroup(e.target.value as SubGroup)}
                    className="w-full px-3.5 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                  >
                    <option value="">None</option>
                    <option value={SubGroup.G1}>G1</option>
                    <option value={SubGroup.G2}>G2</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                  Allocated Batch
                </label>
                <select
                  required
                  value={batchId}
                  onChange={(e) => setBatchId(e.target.value)}
                  className="w-full px-3.5 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                >
                  <option value="">Select Batch...</option>
                  {batchesData?.items?.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} ({formatAcademicYear(b.year)})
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
                  <span>{editingStudent ? 'Save Changes' : 'Create Student'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Confirmation Modal */}
      {confirmResetStudent && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl relative">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 shrink-0">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-white">Reset Student Password?</h3>
                <p className="text-xs text-slate-400">{confirmResetStudent.name} (Admission # {confirmResetStudent.admissionNumber})</p>
              </div>
            </div>
            <p className="text-sm text-slate-300 mb-4">
              Are you sure you want to reset the password for student{' '}
              <span className="font-semibold text-white">{confirmResetStudent.name}</span>?
              Their password will be reset to the default value (the last 10 digits of their phone number).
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
                  setConfirmResetStudent(null);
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

      {/* Credentials Issued / Reset Modal */}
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
              Credentials reset for <strong>{credModal.studentName}</strong> (Admission # {credModal.admissionNumber}). The password has been set to their default password.
            </p>

            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between mb-5">
              <span className="font-mono text-sm text-amber-300 font-semibold tracking-wider">
                {credModal.defaultPassword}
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
                onClick={() => setCredModal({ isOpen: false, studentName: '', admissionNumber: '' })}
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
