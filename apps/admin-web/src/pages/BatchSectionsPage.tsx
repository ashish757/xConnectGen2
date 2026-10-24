import React, { useState, useMemo, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ChevronLeft,
  Layers,
  Plus,
  Users,
  CheckCircle2,
  AlertCircle,
  Save,
  FileSpreadsheet,
  Filter,
  Loader2,
  Sparkles,
  Search,
  Check,
} from 'lucide-react';
import {
  useGetBatchesQuery,
  useGetStudentsQuery,
  useGetBatchPartitionsQuery,
  useGetBatchSectionsQuery,
  useSetBatchSectionsMutation,
} from '../api/apiSlice';

export const BatchSectionsPage: React.FC = () => {
  const { batchId = '' } = useParams<{ batchId: string }>();

  // Fetch batch details
  const { data: batchesData } = useGetBatchesQuery({ pageSize: 100 });
  const batch = batchesData?.items?.find((b) => b.id === batchId);

  // Fetch students in this batch
  const { data: studentsData, isLoading: loadingStudents } = useGetStudentsQuery(
    { batchId, pageSize: 250 },
    { skip: !batchId },
  );

  // Fetch partitions for this batch
  const {
    data: partitionsData,
    refetch: refetchPartitions,
  } = useGetBatchPartitionsQuery(batchId, { skip: !batchId });

  const existingPartitions = useMemo(() => {
    return partitionsData?.partitions?.map((p) => p.partition) || [];
  }, [partitionsData?.partitions]);

  // Selected partition state (defaults to 'LAB' or first existing partition)
  const [selectedPartition, setSelectedPartition] = useState<string>('LAB');

  useEffect(() => {
    if (existingPartitions.length > 0 && !existingPartitions.includes(selectedPartition)) {
      setSelectedPartition(existingPartitions[0]);
    }
  }, [existingPartitions, selectedPartition]);

  // Fetch section data for the active partition
  const {
    data: sectionsData,
    isLoading: loadingSections,
    refetch: refetchSections,
  } = useGetBatchSectionsQuery(
    { batchId, partition: selectedPartition },
    { skip: !batchId || !selectedPartition },
  );

  const [setBatchSections, { isLoading: isSaving }] = useSetBatchSectionsMutation();

  // Local staged assignments: studentId -> sectionCode (null for unassigned)
  const [stagedAssignments, setStagedAssignments] = useState<Record<string, string | null>>({});
  const [knownSectionCodes, setKnownSectionCodes] = useState<string[]>([]);
  const [selectedStudentIds, setSelectedStudentIds] = useState<Set<string>>(new Set());

  // Filter & search states
  const [searchQuery, setSearchQuery] = useState('');
  const [filterSection, setFilterSection] = useState<string>('ALL');

  // Modals
  const [isNewPartitionOpen, setIsNewPartitionOpen] = useState(false);
  const [newPartitionName, setNewPartitionName] = useState('');
  const [isAddSectionOpen, setIsAddSectionOpen] = useState(false);
  const [newSectionCode, setNewSectionCode] = useState('');
  const [isFillFromListOpen, setIsFillFromListOpen] = useState(false);
  const [fillListText, setFillListText] = useState('');
  const [fillListPreview, setFillListPreview] = useState<{
    matched: Array<{ studentId: string; admissionNumber: string; name: string; sectionCode: string }>;
    unmatched: string[];
  } | null>(null);

  const [toastMessage, setToastMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Sync staged assignments whenever sectionsData arrives or partition changes
  useEffect(() => {
    const initial: Record<string, string | null> = {};
    const codes = new Set<string>();

    if (sectionsData) {
      for (const sec of sectionsData.sections) {
        codes.add(sec.code);
        for (const st of sec.students) {
          initial[st.id] = sec.code;
        }
      }
      for (const st of sectionsData.unassignedStudents) {
        initial[st.id] = null;
      }
    } else if (studentsData?.items) {
      // If no section data yet for this partition, all students start unassigned
      for (const s of studentsData.items) {
        initial[s.id] = null;
      }
    }

    // Default LAB sections if empty
    if (selectedPartition === 'LAB' && codes.size === 0) {
      codes.add('G1');
      codes.add('G2');
    }

    setStagedAssignments(initial);
    setKnownSectionCodes(Array.from(codes).sort());
    setSelectedStudentIds(new Set());
    setToastMessage(null);
  }, [sectionsData, selectedPartition, studentsData?.items]);

  // Check dirty state
  const isDirty = useMemo(() => {
    if (!sectionsData) return false;
    const original: Record<string, string | null> = {};
    for (const sec of sectionsData.sections) {
      for (const st of sec.students) {
        original[st.id] = sec.code;
      }
    }
    for (const st of sectionsData.unassignedStudents) {
      original[st.id] = null;
    }

    for (const [stId, code] of Object.entries(stagedAssignments)) {
      if ((original[stId] ?? null) !== (code ?? null)) {
        return true;
      }
    }
    return false;
  }, [sectionsData, stagedAssignments]);

  // Compute live counts
  const liveStats = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const code of knownSectionCodes) {
      counts[code] = 0;
    }
    let unassigned = 0;

    const allStudents = studentsData?.items || [];
    for (const s of allStudents) {
      const assigned = stagedAssignments[s.id];
      if (assigned) {
        counts[assigned] = (counts[assigned] || 0) + 1;
      } else {
        unassigned++;
      }
    }

    return { counts, unassigned, total: allStudents.length };
  }, [knownSectionCodes, stagedAssignments, studentsData?.items]);

  // Filtered students for display
  const filteredStudents = useMemo(() => {
    const list = studentsData?.items || [];
    return list.filter((s) => {
      const matchesSearch =
        searchQuery.trim() === '' ||
        s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.admissionNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.collegeEmail.toLowerCase().includes(searchQuery.toLowerCase());

      if (!matchesSearch) return false;

      const assigned = stagedAssignments[s.id] ?? null;
      if (filterSection === 'ALL') return true;
      if (filterSection === 'UNASSIGNED') return assigned === null;
      return assigned === filterSection;
    });
  }, [studentsData?.items, searchQuery, filterSection, stagedAssignments]);

  // Selection handlers
  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedStudentIds(new Set(filteredStudents.map((s) => s.id)));
    } else {
      setSelectedStudentIds(new Set());
    }
  };

  const handleToggleStudent = (id: string) => {
    const next = new Set(selectedStudentIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setSelectedStudentIds(next);
  };

  // Bulk assign
  const handleBulkAssign = (code: string | null) => {
    setStagedAssignments((prev) => {
      const next = { ...prev };
      for (const id of selectedStudentIds) {
        next[id] = code;
      }
      return next;
    });
    setSelectedStudentIds(new Set());
    setToastMessage({
      type: 'success',
      text: `Assigned ${selectedStudentIds.size} student(s) to ${code || 'Unassigned'}.`,
    });
  };

  // Create partition
  const handleCreatePartition = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newPartitionName.trim().toUpperCase();
    if (!clean || !/^[A-Z0-9-]{1,20}$/.test(clean)) {
      alert('Partition name must be 1-20 uppercase alphanumeric or hyphen characters (e.g. LAB, VA301).');
      return;
    }
    setSelectedPartition(clean);
    setIsNewPartitionOpen(false);
    setNewPartitionName('');
  };

  // Add section code
  const handleAddSectionCode = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newSectionCode.trim().toUpperCase();
    if (!clean || !/^[A-Z0-9-]{1,20}$/.test(clean)) {
      alert('Section code must be 1-20 uppercase alphanumeric or hyphen characters (e.g. G1, DV1).');
      return;
    }
    if (!knownSectionCodes.includes(clean)) {
      setKnownSectionCodes((prev) => [...prev, clean].sort());
    }
    setIsAddSectionOpen(false);
    setNewSectionCode('');
  };

  // Parse "fill from list"
  const handleParseFillList = () => {
    const lines = fillListText.split(/\r?\n/);
    const studentMap = new Map<string, { id: string; name: string; admissionNumber: string }>();
    for (const s of studentsData?.items || []) {
      studentMap.set(s.admissionNumber.trim().toUpperCase(), {
        id: s.id,
        name: s.name,
        admissionNumber: s.admissionNumber,
      });
    }

    const matched: Array<{ studentId: string; admissionNumber: string; name: string; sectionCode: string }> = [];
    const unmatched: string[] = [];

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;

      // Match whitespace or comma separator
      const parts = trimmed.split(/[\s,]+/).filter(Boolean);
      if (parts.length >= 2) {
        const adm = parts[0].toUpperCase();
        const code = parts[1].toUpperCase();
        const st = studentMap.get(adm);
        if (st) {
          matched.push({
            studentId: st.id,
            admissionNumber: st.admissionNumber,
            name: st.name,
            sectionCode: code,
          });
        } else {
          unmatched.push(line);
        }
      } else {
        unmatched.push(line);
      }
    }

    setFillListPreview({ matched, unmatched });
  };

  const handleApplyFillList = () => {
    if (!fillListPreview) return;
    const newCodes = new Set(knownSectionCodes);
    setStagedAssignments((prev) => {
      const next = { ...prev };
      for (const item of fillListPreview.matched) {
        next[item.studentId] = item.sectionCode;
        newCodes.add(item.sectionCode);
      }
      return next;
    });

    setKnownSectionCodes(Array.from(newCodes).sort());
    setIsFillFromListOpen(false);
    setFillListText('');
    setFillListPreview(null);
    setToastMessage({
      type: 'success',
      text: `Applied section assignments for ${fillListPreview.matched.length} student(s).`,
    });
  };

  // Save changes
  const handleSave = async () => {
    if (!batchId || !selectedPartition) return;
    try {
      const assignments = Object.entries(stagedAssignments).map(([studentId, code]) => ({
        studentId,
        code: code || null,
      }));

      await setBatchSections({
        batchId,
        partition: selectedPartition,
        assignments,
      }).unwrap();

      setToastMessage({
        type: 'success',
        text: `Successfully saved sections for partition ${selectedPartition}!`,
      });
      refetchSections();
      refetchPartitions();
    } catch (err: any) {
      setToastMessage({
        type: 'error',
        text: err?.data?.message || err?.message || 'Failed to save sections.',
      });
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-900/60 p-5 rounded-2xl border border-slate-800/80 shadow-xl">
        <div className="flex items-center gap-3">
          <Link
            to="/batches"
            className="p-2 rounded-xl bg-slate-950 border border-slate-800 text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-white flex items-center gap-2">
                <Layers className="w-5 h-5 text-indigo-400" />
                <span>Batch Sections Management</span>
              </h1>
              {batch && (
                <span className="font-mono text-sm px-2.5 py-0.5 rounded-lg bg-indigo-500/10 text-indigo-300 border border-indigo-500/20 font-bold">
                  {batch.code}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Configure parallel cohort groups, partition structures (e.g. LAB, VA301), and individual student assignments.
            </p>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setIsFillFromListOpen(true)}
            className="px-3.5 py-2 bg-slate-950 hover:bg-slate-800 text-slate-300 hover:text-white text-xs font-semibold rounded-xl border border-slate-800 transition flex items-center gap-1.5 cursor-pointer shadow-sm"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
            <span>Fill from List</span>
          </button>

          <button
            onClick={handleSave}
            disabled={isSaving || !isDirty}
            className={`px-4 py-2 text-xs font-semibold rounded-xl transition flex items-center gap-2 shadow-lg cursor-pointer ${
              isDirty
                ? 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-indigo-600/30'
                : 'bg-slate-800 text-slate-500 cursor-not-allowed opacity-60'
            }`}
          >
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{isSaving ? 'Saving...' : 'Save Changes'}</span>
            {isDirty && (
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse ml-0.5" />
            )}
          </button>
        </div>
      </div>

      {toastMessage && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between ${
            toastMessage.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/20 text-rose-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {toastMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
            )}
            <span>{toastMessage.text}</span>
          </div>
          <button
            onClick={() => setToastMessage(null)}
            className="text-slate-400 hover:text-white text-xs ml-4 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Partition Selector & Management */}
      <div className="bg-slate-900/40 p-4 rounded-2xl border border-slate-800/80 space-y-4 shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider mr-1">
              Partition:
            </span>
            {/* Partition tabs */}
            {Array.from(new Set(['LAB', ...existingPartitions])).map((part) => (
              <button
                key={part}
                onClick={() => setSelectedPartition(part)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-mono font-bold transition cursor-pointer flex items-center gap-1.5 border ${
                  selectedPartition === part
                    ? 'bg-indigo-600 text-white border-indigo-500 shadow-md shadow-indigo-600/20'
                    : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white hover:bg-slate-850'
                }`}
              >
                <span>{part}</span>
              </button>
            ))}

            <button
              onClick={() => setIsNewPartitionOpen(true)}
              className="px-2.5 py-1.5 rounded-xl text-xs text-slate-400 hover:text-white bg-slate-950 border border-dashed border-slate-700 hover:border-slate-500 transition cursor-pointer flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Partition</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsAddSectionOpen(true)}
              className="px-3 py-1.5 rounded-xl text-xs bg-slate-950 border border-slate-800 text-slate-300 hover:text-white hover:bg-slate-850 transition cursor-pointer flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5 text-indigo-400" />
              <span>Add Section Code</span>
            </button>
          </div>
        </div>

        {/* Live Counts Summary */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/60">
          <span className="text-xs text-slate-400 mr-2 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-slate-500" />
            <span>Total Enrolled: <strong className="text-white font-mono">{liveStats.total}</strong></span>
          </span>

          <div className="h-4 w-px bg-slate-800 mx-1" />

          {knownSectionCodes.map((code) => {
            const count = liveStats.counts[code] || 0;
            return (
              <div
                key={code}
                className="px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs font-mono flex items-center gap-1.5"
              >
                <span className="font-bold">{code}:</span>
                <span className="bg-emerald-500/20 px-1.5 py-0.2 rounded text-[10px] text-emerald-200">
                  {count} students
                </span>
              </div>
            );
          })}

          <div
            className={`px-2.5 py-1 rounded-lg border text-xs font-mono flex items-center gap-1.5 ${
              liveStats.unassigned > 0
                ? 'bg-amber-500/10 border-amber-500/20 text-amber-300'
                : 'bg-slate-950 border-slate-800 text-slate-400'
            }`}
          >
            <span>Unassigned:</span>
            <span
              className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                liveStats.unassigned > 0
                  ? 'bg-amber-500/20 text-amber-200'
                  : 'bg-slate-850 text-slate-400'
              }`}
            >
              {liveStats.unassigned}
            </span>
          </div>
        </div>
      </div>

      {/* Roster Controls: Search, Filter, Bulk Actions */}
      <div className="bg-slate-900/40 p-3.5 rounded-2xl border border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[280px]">
          {/* Search */}
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by student name or roll no..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 text-xs focus:outline-none focus:border-indigo-500"
            />
          </div>

          {/* Filter by Section */}
          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-500" />
            <select
              value={filterSection}
              onChange={(e) => setFilterSection(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-300 text-xs focus:outline-none focus:border-indigo-500 cursor-pointer"
            >
              <option value="ALL">All Sections</option>
              <option value="UNASSIGNED">Unassigned Only</option>
              {knownSectionCodes.map((c) => (
                <option key={c} value={c}>
                  Section {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Bulk Action Controls */}
        <div className="flex items-center gap-2">
          {selectedStudentIds.size > 0 && (
            <div className="flex items-center gap-2 bg-indigo-950/40 border border-indigo-800/50 px-3 py-1 rounded-xl">
              <span className="text-indigo-300 font-semibold text-xs">
                {selectedStudentIds.size} selected:
              </span>
              <div className="flex items-center gap-1">
                {knownSectionCodes.map((code) => (
                  <button
                    key={code}
                    onClick={() => handleBulkAssign(code)}
                    className="px-2 py-0.5 rounded text-[11px] font-mono bg-indigo-600 hover:bg-indigo-500 text-white font-semibold transition cursor-pointer"
                  >
                    Assign {code}
                  </button>
                ))}
                <button
                  onClick={() => handleBulkAssign(null)}
                  className="px-2 py-0.5 rounded text-[11px] font-mono bg-slate-800 hover:bg-slate-700 text-slate-300 transition cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Roster Table */}
      <div className="bg-slate-900/40 rounded-2xl border border-slate-800/80 overflow-hidden shadow-2xl">
        {loadingStudents || loadingSections ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-400">
            <Loader2 className="w-8 h-8 animate-spin text-indigo-400" />
            <span className="text-sm font-medium">Loading roster and section assignments...</span>
          </div>
        ) : filteredStudents.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-950 border-b border-slate-800 text-slate-400 uppercase tracking-wider font-semibold text-[11px]">
                  <th className="p-3 w-10 text-center">
                    <input
                      type="checkbox"
                      checked={
                        filteredStudents.length > 0 &&
                        filteredStudents.every((s) => selectedStudentIds.has(s.id))
                      }
                      onChange={(e) => handleSelectAll(e.target.checked)}
                      className="rounded border-slate-800 text-indigo-600 focus:ring-0 cursor-pointer"
                    />
                  </th>
                  <th className="p-3 w-40 font-mono">Admission No</th>
                  <th className="p-3">Student Name</th>
                  <th className="p-3">Email</th>
                  <th className="p-3 w-56">Section ({selectedPartition})</th>
                  <th className="p-3 w-28 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-medium">
                {filteredStudents.map((st) => {
                  const assignedCode = stagedAssignments[st.id] ?? null;
                  const isSelected = selectedStudentIds.has(st.id);

                  return (
                    <tr
                      key={st.id}
                      className={`transition ${
                        isSelected
                          ? 'bg-indigo-950/20'
                          : 'hover:bg-slate-850/40'
                      }`}
                    >
                      <td className="p-3 text-center" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleStudent(st.id)}
                          className="rounded border-slate-800 text-indigo-600 focus:ring-0 cursor-pointer"
                        />
                      </td>
                      <td className="p-3 font-mono font-semibold text-white">
                        {st.admissionNumber}
                      </td>
                      <td className="p-3 text-slate-200">
                        {st.name}
                      </td>
                      <td className="p-3 text-slate-400 font-mono text-[11px]">
                        {st.collegeEmail}
                      </td>
                      <td className="p-3">
                        <select
                          value={assignedCode || ''}
                          onChange={(e) => {
                            const val = e.target.value.trim();
                            setStagedAssignments((prev) => ({
                              ...prev,
                              [st.id]: val ? val : null,
                            }));
                          }}
                          className={`w-full px-3 py-1.5 rounded-xl font-mono text-xs border transition cursor-pointer focus:outline-none ${
                            assignedCode
                              ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-300 font-bold'
                              : 'bg-slate-950 border-slate-800 text-slate-400'
                          }`}
                        >
                          <option value="">— Unassigned —</option>
                          {knownSectionCodes.map((code) => (
                            <option key={code} value={code}>
                              Section {code}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-3 text-center">
                        {assignedCode ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-mono">
                            <Check className="w-3 h-3" />
                            <span>{assignedCode}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-400 border border-amber-500/20">
                            Unassigned
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-20 text-center text-slate-500">
            <p className="text-sm">No students match the current filters.</p>
          </div>
        )}
      </div>

      {/* New Partition Modal */}
      {isNewPartitionOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Layers className="w-5 h-5 text-indigo-400" />
              <span>Create New Batch Partition</span>
            </h3>
            <p className="text-xs text-slate-400">
              Partitions divide a batch into independent parallel tracks (e.g. <code>LAB</code> for G1/G2, <code>VA301</code> for elective tracks).
            </p>
            <form onSubmit={handleCreatePartition} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                  Partition Identifier
                </label>
                <input
                  type="text"
                  placeholder="e.g. VA301, ELECTIVE, TUTORIAL"
                  value={newPartitionName}
                  onChange={(e) => setNewPartitionName(e.target.value.toUpperCase())}
                  maxLength={20}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono text-white focus:outline-none focus:border-indigo-500"
                  autoFocus
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setIsNewPartitionOpen(false)}
                  className="px-4 py-2 text-xs text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl transition cursor-pointer shadow-md"
                >
                  Create & Select
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Section Code Modal */}
      {isAddSectionOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Plus className="w-5 h-5 text-indigo-400" />
              <span>Add Section Code to {selectedPartition}</span>
            </h3>
            <p className="text-xs text-slate-400">
              Add a new group code within this partition (e.g. <code>DV1</code>, <code>DV2</code>, <code>FCC</code>).
            </p>
            <form onSubmit={handleAddSectionCode} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                  Section Code
                </label>
                <input
                  type="text"
                  placeholder="e.g. G1, G2, DV1, DV2, FCC"
                  value={newSectionCode}
                  onChange={(e) => setNewSectionCode(e.target.value.toUpperCase())}
                  maxLength={20}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono text-white focus:outline-none focus:border-indigo-500"
                  autoFocus
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddSectionOpen(false)}
                  className="px-4 py-2 text-xs text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl transition cursor-pointer shadow-md"
                >
                  Add Code
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Fill from List Modal */}
      {isFillFromListOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
              <span>Bulk Assign from List ({selectedPartition})</span>
            </h3>
            <p className="text-xs text-slate-400">
              Paste lines formatted as <code>&lt;admissionNumber&gt; &lt;sectionCode&gt;</code> (space, tab, or comma separated).
            </p>

            <textarea
              rows={8}
              placeholder={`21BCSE101 G1\n21BCSE102 G1\n21BCSE103 G2`}
              value={fillListText}
              onChange={(e) => setFillListText(e.target.value)}
              className="w-full p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono text-white focus:outline-none focus:border-indigo-500"
            />

            <div className="flex justify-between items-center">
              <button
                type="button"
                onClick={handleParseFillList}
                className="px-3.5 py-1.5 text-xs font-semibold text-indigo-300 bg-indigo-950/60 border border-indigo-800/80 hover:bg-indigo-900/60 rounded-xl transition cursor-pointer flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Parse & Preview</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsFillFromListOpen(false);
                    setFillListText('');
                    setFillListPreview(null);
                  }}
                  className="px-4 py-2 text-xs text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleApplyFillList}
                  disabled={!fillListPreview || fillListPreview.matched.length === 0}
                  className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl transition cursor-pointer shadow-md"
                >
                  Apply to Roster ({fillListPreview?.matched.length || 0})
                </button>
              </div>
            </div>

            {fillListPreview && (
              <div className="space-y-3 pt-3 border-t border-slate-800">
                <div className="flex items-center gap-4 text-xs font-mono">
                  <span className="text-emerald-400 font-semibold">
                    ✓ Matched: {fillListPreview.matched.length}
                  </span>
                  <span className="text-amber-400 font-semibold">
                    ⚠ Unmatched / Invalid: {fillListPreview.unmatched.length}
                  </span>
                </div>

                {fillListPreview.unmatched.length > 0 && (
                  <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl space-y-1">
                    <span className="text-[11px] font-bold text-amber-300">
                      Unmatched Lines (Student admission number not found in this batch):
                    </span>
                    <pre className="text-[10px] font-mono text-amber-200/80 max-h-24 overflow-y-auto">
                      {fillListPreview.unmatched.join('\n')}
                    </pre>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
