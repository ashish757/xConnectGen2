import React, { useState } from 'react';
import {
  BookOpen,
  Plus,
  Search,
  CheckCircle2,
  XCircle,
  Loader2,
  Edit2,
  AlertCircle,
  Building2,
  FlaskConical,
  Boxes,
} from 'lucide-react';
import {
  useGetSubjectsQuery,
  useGetDepartmentsQuery,
  useCreateSubjectMutation,
  useUpdateSubjectMutation,
  useSetSubjectActiveMutation,
  useGetBatchGroupsQuery,
  useGetGroupSubjectsQuery,
  useAddGroupSubjectMutation,
  useSetGroupSubjectsMutation,
} from '../api/apiSlice';
import { SubjectType, BatchGroupStatus, type SubjectResponse } from '@xconnect/contracts';
import { getSubjectColor } from '../utils/timetableLayout';

export const SubjectsPage: React.FC = () => {
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [departmentFilter, setDepartmentFilter] = useState<string>('');
  const [missingDeptOnly, setMissingDeptOnly] = useState(false);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<SubjectResponse | null>(null);

  // Form states
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [shortName, setShortName] = useState('');
  const [type, setType] = useState<SubjectType>(SubjectType.THEORY);
  const [departmentId, setDepartmentId] = useState('');
  const [assignmentMode, setAssignmentMode] = useState<'ALL' | 'EXCLUSIVE' | 'NONE'>('ALL');
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Status toggle confirmation
  const [confirmToggleSubject, setConfirmToggleSubject] = useState<SubjectResponse | null>(null);
  const [toggleError, setToggleError] = useState<string | null>(null);

  const { data: deptsData } = useGetDepartmentsQuery({ pageSize: 100 });
  const { data: batchGroupsData } = useGetBatchGroupsQuery({
    status: BatchGroupStatus.ACTIVE,
    pageSize: 100,
  });
  const { data: groupSubjectsViews, refetch: refetchGroupSubjects } = useGetGroupSubjectsQuery();

  const activeBatchGroups = batchGroupsData?.items || [];

  const { data, isLoading, refetch } = useGetSubjectsQuery({
    search: search || undefined,
    active: activeFilter === 'ALL' ? undefined : activeFilter === 'ACTIVE',
    departmentId: departmentFilter || undefined,
    missingDepartment: missingDeptOnly || undefined,
  });

  const [createSubject, { isLoading: isCreating }] = useCreateSubjectMutation();
  const [updateSubject, { isLoading: isUpdating }] = useUpdateSubjectMutation();
  const [setActive, { isLoading: isToggling }] = useSetSubjectActiveMutation();
  const [addGroupSubject] = useAddGroupSubjectMutation();
  const [setGroupSubjects] = useSetGroupSubjectsMutation();

  const handleOpenCreate = () => {
    setEditingSubject(null);
    setCode('');
    setName('');
    setShortName('');
    setType(SubjectType.THEORY);
    setDepartmentId(deptsData?.items?.[0]?.id || '');
    // Default to 'ALL' (all batch groups have common subjects)
    setAssignmentMode('ALL');
    setSelectedGroupIds(activeBatchGroups.map((g) => g.id));
    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (sub: SubjectResponse) => {
    setEditingSubject(sub);
    setCode(sub.code);
    setName(sub.name);
    setShortName(sub.shortName || '');
    setType(sub.type || SubjectType.THEORY);
    setDepartmentId(sub.departmentId || '');

    // Check which batch groups currently contain this subject
    const containingGroupIds = (groupSubjectsViews || [])
      .filter((g) => g.subjects.some((s) => s.subjectId === sub.id))
      .map((g) => g.batchGroupId);

    if (activeBatchGroups.length > 0 && containingGroupIds.length >= activeBatchGroups.length) {
      setAssignmentMode('ALL');
      setSelectedGroupIds(activeBatchGroups.map((g) => g.id));
    } else if (containingGroupIds.length > 0) {
      setAssignmentMode('EXCLUSIVE');
      setSelectedGroupIds(containingGroupIds);
    } else {
      setAssignmentMode('NONE');
      setSelectedGroupIds([]);
    }

    setErrorMsg(null);
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedCode = code.trim().toUpperCase();
    const trimmedName = name.trim();
    const trimmedShortName = shortName.trim() || null;

    if (!trimmedCode || !trimmedName) {
      setErrorMsg('Subject code and name are required.');
      return;
    }
    if (trimmedShortName && trimmedShortName.length > 12) {
      setErrorMsg('Short name cannot exceed 12 characters.');
      return;
    }
    if (!departmentId) {
      setErrorMsg('Department is required.');
      return;
    }

    const targetGroupIds =
      assignmentMode === 'ALL'
        ? activeBatchGroups.map((g) => g.id)
        : assignmentMode === 'EXCLUSIVE'
        ? selectedGroupIds
        : [];

    try {
      if (editingSubject) {
        await updateSubject({
          id: editingSubject.id,
          name: trimmedName,
          shortName: trimmedShortName,
          type,
          departmentId,
        }).unwrap();

        // Synchronize group subjects for this subject
        for (const group of activeBatchGroups) {
          const groupView = groupSubjectsViews?.find((g) => g.batchGroupId === group.id);
          const hasSub = groupView?.subjects.some((s) => s.subjectId === editingSubject.id);
          const shouldHave = targetGroupIds.includes(group.id);

          if (shouldHave && !hasSub) {
            try {
              await addGroupSubject({ batchGroupId: group.id, subjectId: editingSubject.id }).unwrap();
            } catch {
              // ignore duplicate or handled error
            }
          } else if (!shouldHave && hasSub) {
            const currentIds = (groupView?.subjects || [])
              .filter((s) => s.subjectId !== editingSubject.id)
              .map((s) => s.subjectId);
            try {
              await setGroupSubjects({ batchGroupId: group.id, subjectIds: currentIds }).unwrap();
            } catch {
              // ignore
            }
          }
        }
      } else {
        const createdSub = await createSubject({
          code: trimmedCode,
          name: trimmedName,
          shortName: trimmedShortName,
          type,
          departmentId,
        }).unwrap();

        if (createdSub?.id && targetGroupIds.length > 0) {
          for (const gid of targetGroupIds) {
            try {
              await addGroupSubject({ batchGroupId: gid, subjectId: createdSub.id }).unwrap();
            } catch {
              // ignore duplicate
            }
          }
        }
      }
      setIsModalOpen(false);
      refetch();
      refetchGroupSubjects();
    } catch (err: any) {
      setErrorMsg(err?.data?.message || err?.message || 'Failed to save subject.');
    }
  };

  const handleConfirmToggleActive = async () => {
    if (!confirmToggleSubject) return;
    setToggleError(null);

    try {
      await setActive({
        id: confirmToggleSubject.id,
        active: !confirmToggleSubject.active,
      }).unwrap();
      setConfirmToggleSubject(null);
      refetch();
    } catch (err: any) {
      setToggleError(
        err?.data?.message ||
          'Failed to update subject status. Active timetable slots may reference this subject.',
      );
    }
  };

  const subjects = data?.items || [];
  const deptMap = new Map(deptsData?.items?.map((d) => [d.id, d]) || []);

  return (
    <div className="space-y-6 max-w-7xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2.5">
            <BookOpen className="w-6 h-6 text-indigo-400" />
            <span>Academic Subjects</span>
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Manage courses and syllabus subjects tied to academic departments. Colors are generated automatically from course codes.
          </p>
        </div>
        <button
          onClick={handleOpenCreate}
          className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold rounded-xl shadow-lg shadow-indigo-600/20 transition cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>New Subject</span>
        </button>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-wrap gap-3 items-center justify-between bg-slate-900/60 p-4 rounded-2xl border border-slate-800/80">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search code or subject title..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Department Filter */}
          <select
            value={departmentFilter}
            onChange={(e) => {
              setDepartmentFilter(e.target.value);
              if (e.target.value) setMissingDeptOnly(false);
            }}
            disabled={missingDeptOnly}
            className="px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 disabled:opacity-50"
          >
            <option value="">All Departments</option>
            {deptsData?.items?.map((d) => (
              <option key={d.id} value={d.id}>
                {d.code} — {d.name}
              </option>
            ))}
          </select>

          {/* Missing Department Toggle */}
          <button
            type="button"
            onClick={() => {
              setMissingDeptOnly(!missingDeptOnly);
              if (!missingDeptOnly) setDepartmentFilter('');
            }}
            className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer flex items-center gap-1.5 ${
              missingDeptOnly
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                : 'bg-slate-950 text-slate-400 hover:text-slate-200 border-slate-800'
            }`}
          >
            <AlertCircle className="w-3.5 h-3.5" />
            <span>Missing Dept</span>
          </button>

          {/* Active Status Filters */}
          <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
            {(['ALL', 'ACTIVE', 'INACTIVE'] as const).map((filter) => (
              <button
                key={filter}
                onClick={() => setActiveFilter(filter)}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                  activeFilter === filter
                    ? 'bg-indigo-600/30 text-indigo-300 border border-indigo-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {filter === 'ALL' ? 'All' : filter}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Table Content */}
      <div className="bg-slate-900/40 rounded-2xl border border-slate-800/80 overflow-hidden shadow-xl">
        {isLoading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-400">
            <Loader2 className="w-7 h-7 animate-spin text-indigo-400" />
            <span className="text-sm">Loading course catalog...</span>
          </div>
        ) : subjects.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-300">
              <thead className="bg-slate-950/60 text-xs font-semibold text-slate-400 uppercase tracking-wider border-b border-slate-800/80">
                <tr>
                  <th className="py-3.5 px-6">Course Code</th>
                  <th className="py-3.5 px-6">Subject Name</th>
                  <th className="py-3.5 px-6">Department</th>
                  <th className="py-3.5 px-6">Batch Group(s)</th>
                  <th className="py-3.5 px-6">Status</th>
                  <th className="py-3.5 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {subjects.map((sub) => {
                  const palette = getSubjectColor(sub.code);
                  const dept = sub.departmentId ? deptMap.get(sub.departmentId) : null;
                  const deptDisplayName =
                    sub.departmentName || dept?.name || sub.departmentCode || dept?.code;

                  return (
                    <tr key={sub.id} className="hover:bg-slate-800/30 transition">
                      <td className="py-4 px-6 font-mono font-bold">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-lg text-xs font-semibold border ${palette.badge}`}
                        >
                          {sub.code}
                        </span>
                      </td>
                      <td className="py-4 px-6 font-medium text-slate-100 flex items-center gap-2">
                        <span>{sub.name}</span>
                        {sub.shortName && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                            {sub.shortName}
                          </span>
                        )}
                        {sub.type === SubjectType.LAB && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold tracking-wider uppercase bg-purple-500/20 text-purple-300 border border-purple-500/30 flex items-center gap-1">
                            <FlaskConical className="w-2.5 h-2.5" />
                            <span>LAB</span>
                          </span>
                        )}
                      </td>
                      <td className="py-4 px-6">
                        {deptDisplayName ? (
                          <span className="flex items-center gap-1.5 text-slate-300 text-xs">
                            <Building2 className="w-3.5 h-3.5 text-slate-400" />
                            <span>{deptDisplayName}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-amber-500/10 text-amber-400 border border-amber-500/20">
                            <AlertCircle className="w-3 h-3" />
                            <span>Unassigned</span>
                          </span>
                        )}
                      </td>
                      <td className="py-4 px-6">
                        {(() => {
                          const containing = (groupSubjectsViews || []).filter((g) =>
                            g.subjects.some((s) => s.subjectId === sub.id),
                          );
                          if (
                            activeBatchGroups.length > 0 &&
                            containing.length >= activeBatchGroups.length
                          ) {
                            return (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                                <Boxes className="w-3 h-3 text-emerald-400" />
                                <span>All Groups (Shared)</span>
                              </span>
                            );
                          }
                          if (containing.length === 1) {
                            return (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                <Boxes className="w-3 h-3 text-amber-400" />
                                <span>Exclusive: {containing[0].batchGroupName}</span>
                              </span>
                            );
                          }
                          if (containing.length > 1) {
                            return (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                                <Boxes className="w-3 h-3 text-indigo-400" />
                                <span>{containing.length} Groups</span>
                              </span>
                            );
                          }
                          return (
                            <span className="text-slate-500 text-xs italic">Unassigned</span>
                          );
                        })()}
                      </td>
                      <td className="py-4 px-6">
                        <button
                          onClick={() => {
                            setToggleError(null);
                            setConfirmToggleSubject(sub);
                          }}
                          title="Click to toggle status"
                          className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full font-medium transition cursor-pointer ${
                            sub.active
                              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20'
                              : 'bg-slate-800 text-slate-400 border border-slate-700 hover:bg-slate-750'
                          }`}
                        >
                          {sub.active ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5" />
                          )}
                          <span>{sub.active ? 'ACTIVE' : 'INACTIVE'}</span>
                        </button>
                      </td>
                      <td className="py-4 px-6 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => handleOpenEdit(sub)}
                            className="p-1.5 hover:bg-slate-800 text-slate-400 hover:text-white rounded-lg transition cursor-pointer"
                            title="Edit Subject"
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
          <div className="py-16 text-center text-slate-500">
            <BookOpen className="w-8 h-8 mx-auto mb-2 opacity-40" />
            <p className="text-sm">No subjects found matching your criteria.</p>
          </div>
        )}
      </div>

      {/* Confirmation Dialog for Status Toggle */}
      {confirmToggleSubject && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl relative">
            <h3 className="text-lg font-bold text-white mb-2">
              {confirmToggleSubject.active ? 'Deactivate Subject?' : 'Reactivate Subject?'}
            </h3>
            <p className="text-sm text-slate-300 mb-4">
              {confirmToggleSubject.active ? (
                <>
                  Are you sure you want to deactivate{' '}
                  <span className="font-semibold text-white">
                    {confirmToggleSubject.name} ({confirmToggleSubject.code})
                  </span>
                  ? This will prevent new timetable slots from using this subject.
                </>
              ) : (
                <>
                  Reactivating{' '}
                  <span className="font-semibold text-white">
                    {confirmToggleSubject.name} ({confirmToggleSubject.code})
                  </span>{' '}
                  will make it available for timetable scheduling again.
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
                onClick={() => setConfirmToggleSubject(null)}
                className="px-4 py-2 rounded-xl text-sm font-medium text-slate-400 hover:text-white hover:bg-slate-800 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmToggleActive}
                disabled={isToggling}
                className={`px-4 py-2 rounded-xl text-sm font-medium text-white transition flex items-center gap-2 ${
                  confirmToggleSubject.active
                    ? 'bg-rose-600 hover:bg-rose-500'
                    : 'bg-emerald-600 hover:bg-emerald-500'
                }`}
              >
                {isToggling && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {confirmToggleSubject.active
                    ? 'Confirm Deactivation'
                    : 'Confirm Reactivation'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6 shadow-2xl">
            <h2 className="text-lg font-bold text-white mb-4">
              {editingSubject ? `Edit ${editingSubject.code}` : 'Create New Subject'}
            </h2>

            {errorMsg && (
              <div className="mb-4 p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-400 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                  Subject Code {!editingSubject && <span className="text-rose-400">*</span>}
                </label>
                <input
                  type="text"
                  disabled={Boolean(editingSubject)}
                  placeholder="e.g. CS101, MA201"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed font-mono"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                  Subject Title / Name <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. Introduction to Computer Science"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-indigo-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                  Short Name (Optional, max 12 chars)
                </label>
                <input
                  type="text"
                  maxLength={12}
                  placeholder="e.g. OOPS Lab, ADS, OS"
                  value={shortName}
                  onChange={(e) => setShortName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-indigo-500 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                  Subject Type
                </label>
                <div className="grid grid-cols-2 gap-2 bg-slate-950 p-1 rounded-xl border border-slate-800">
                  <button
                    type="button"
                    onClick={() => setType(SubjectType.THEORY)}
                    className={`py-2 text-xs font-semibold rounded-lg transition cursor-pointer flex items-center justify-center gap-2 ${
                      type === SubjectType.THEORY
                        ? 'bg-slate-800 text-white shadow-sm border border-slate-700/80'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span>Theory</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setType(SubjectType.LAB)}
                    className={`py-2 text-xs font-semibold rounded-lg transition cursor-pointer flex items-center justify-center gap-2 ${
                      type === SubjectType.LAB
                        ? 'bg-purple-600/30 text-purple-300 shadow-sm border border-purple-500/40 font-bold'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <FlaskConical className="w-3.5 h-3.5" />
                    <span>Lab</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                  Academic Department <span className="text-rose-400">*</span>
                </label>
                <select
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-indigo-500"
                  required
                >
                  <option value="">Select a Department...</option>
                  {deptsData?.items?.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.code} — {d.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Batch Group Assignment Section */}
              <div className="pt-2 border-t border-slate-800">
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Boxes className="w-4 h-4 text-indigo-400" />
                    <span>Batch Group Assignment</span>
                  </span>
                  <span className="text-[10px] text-indigo-400 font-medium">
                    (default: all groups)
                  </span>
                </label>
                <p className="text-xs text-slate-400 mb-2.5">
                  In college setups, core subjects belong to both/all batch groups by default. Only specialized electives are exclusive.
                </p>

                <div className="space-y-2 bg-slate-950/80 p-3 rounded-xl border border-slate-800">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="radio"
                      name="assignmentMode"
                      checked={assignmentMode === 'ALL'}
                      onChange={() => {
                        setAssignmentMode('ALL');
                        setSelectedGroupIds(activeBatchGroups.map((g) => g.id));
                      }}
                      className="mt-0.5 text-indigo-600 focus:ring-indigo-500 bg-slate-900 border-slate-700"
                    />
                    <div>
                      <span className="text-xs font-semibold text-slate-200">
                        All Batch Groups (Shared/Core)
                      </span>
                      <p className="text-[11px] text-slate-400">
                        Standard curriculum: subject is automatically shared across both subgroups ({activeBatchGroups.length} active groups).
                      </p>
                    </div>
                  </label>

                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="radio"
                      name="assignmentMode"
                      checked={assignmentMode === 'EXCLUSIVE'}
                      onChange={() => setAssignmentMode('EXCLUSIVE')}
                      className="mt-0.5 text-indigo-600 focus:ring-indigo-500 bg-slate-900 border-slate-700"
                    />
                    <div>
                      <span className="text-xs font-semibold text-slate-200">
                        Exclusive to Specific Group(s)
                      </span>
                      <p className="text-[11px] text-slate-400">
                        Only available to batches belonging to selected group(s) (e.g. DSTL or elective track).
                      </p>
                    </div>
                  </label>

                  {assignmentMode === 'EXCLUSIVE' && (
                    <div className="mt-2.5 ml-6 pl-2.5 border-l-2 border-indigo-500/40 space-y-1.5">
                      {activeBatchGroups.length === 0 ? (
                        <p className="text-xs text-amber-400">No active batch groups found.</p>
                      ) : (
                        activeBatchGroups.map((g) => (
                          <label key={g.id} className="flex items-center gap-2 cursor-pointer text-xs text-slate-300">
                            <input
                              type="checkbox"
                              checked={selectedGroupIds.includes(g.id)}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedGroupIds((prev) => [...prev, g.id]);
                                } else {
                                  setSelectedGroupIds((prev) => prev.filter((id) => id !== g.id));
                                }
                              }}
                              className="rounded text-indigo-600 focus:ring-indigo-500 bg-slate-900 border-slate-700"
                            />
                            <span className="font-medium text-white">{g.name}</span>
                            {g.branch && (
                              <span className="text-[10px] text-slate-400 font-mono">({g.branch.code})</span>
                            )}
                          </label>
                        ))
                      )}
                    </div>
                  )}

                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="radio"
                      name="assignmentMode"
                      checked={assignmentMode === 'NONE'}
                      onChange={() => {
                        setAssignmentMode('NONE');
                        setSelectedGroupIds([]);
                      }}
                      className="mt-0.5 text-indigo-600 focus:ring-indigo-500 bg-slate-900 border-slate-700"
                    />
                    <div>
                      <span className="text-xs font-semibold text-slate-200">
                        None / Unassigned
                      </span>
                      <p className="text-[11px] text-slate-400">
                        Do not associate with any batch group right now.
                      </p>
                    </div>
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-xs text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreating || isUpdating}
                  className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl shadow-md transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {(isCreating || isUpdating) && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  )}
                  <span>{editingSubject ? 'Save Changes' : 'Create Subject'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
