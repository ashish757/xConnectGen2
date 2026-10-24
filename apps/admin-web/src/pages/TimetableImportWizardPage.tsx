import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  FileSpreadsheet,
  Upload,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Edit2,
  Trash2,
  Loader2,
  X,
  RefreshCw,
  History,
} from 'lucide-react';
import {
  useUploadAcademicImportMutation,
  useGetAcademicImportJobsQuery,
  useGetAcademicImportJobQuery,
  useGetAcademicImportRowsQuery,
  useUpdateAcademicImportRowMutation,
  useRemoveAcademicImportRowMutation,
  useCommitAcademicImportMutation,
  useCancelAcademicImportMutation,
  useRevalidateAcademicImportMutation,
} from '../api/apiSlice';
import {
  ImportJobStatus,
  ImportRowStatus,
  type ImportRowResponse,
} from '@xconnect/contracts';

export const TimetableImportWizardPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'wizard' | 'history'>('wizard');
  const [file, setFile] = useState<File | null>(null);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [rowStatusFilter, setRowStatusFilter] = useState<ImportRowStatus | ''>('');
  const [editingRow, setEditingRow] = useState<ImportRowResponse | null>(null);
  const [editFields, setEditFields] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [timetableName, setTimetableName] = useState<string>('CSE 14');
  const [timetableNotes, setTimetableNotes] = useState<string>('Odd semester 2026-27, branch CSE year 2, group 1');
  const [effectiveFrom, setEffectiveFrom] = useState<string>('2026-07-27');
  const [effectiveTo, setEffectiveTo] = useState<string>('');
  const [defaultLunchAfterPeriod, setDefaultLunchAfterPeriod] = useState<number>(4);
  const [activateOnCommit, setActivateOnCommit] = useState<boolean>(true);

  const [uploadImport, { isLoading: isUploading }] = useUploadAcademicImportMutation();
  const [updateRow, { isLoading: isUpdatingRow }] = useUpdateAcademicImportRowMutation();
  const [removeRow] = useRemoveAcademicImportRowMutation();
  const [commitImport, { isLoading: isCommitting }] = useCommitAcademicImportMutation();
  const [cancelImport] = useCancelAcademicImportMutation();
  const [revalidateImport, { isLoading: isRevalidating }] = useRevalidateAcademicImportMutation();

  const handleRevalidate = async () => {
    if (!activeJobId) return;
    try {
      await revalidateImport(activeJobId).unwrap();
      refetchJob();
      refetchRows();
    } catch (err: any) {
      alert(err?.data?.message || 'Failed to re-validate staged rows.');
    }
  };

  const { data: activeJob, refetch: refetchJob } = useGetAcademicImportJobQuery(
    activeJobId || '',
    { skip: !activeJobId },
  );

  // Poll progress when committing
  useEffect(() => {
    if (!activeJobId) return;
    if (activeJob?.status === ImportJobStatus.COMMITTING) {
      const timer = setTimeout(() => {
        refetchJob();
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [activeJob?.status, activeJobId, refetchJob]);

  const {
    data: rowsData,
    isLoading: loadingRows,
    refetch: refetchRows,
  } = useGetAcademicImportRowsQuery(
    {
      jobId: activeJobId || '',
      status: (rowStatusFilter as ImportRowStatus) || undefined,
      pageSize: 50,
    },
    { skip: !activeJobId },
  );

  const { data: jobsHistory, refetch: refetchHistory } = useGetAcademicImportJobsQuery(
    { pageSize: 20 },
    { skip: activeTab !== 'history' },
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
      setErrorMsg(null);
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setErrorMsg('Please select a .csv or .xlsx timetable spreadsheet.');
      return;
    }

    setErrorMsg(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      if (timetableName.trim()) formData.append('name', timetableName.trim());
      if (timetableNotes.trim()) formData.append('notes', timetableNotes.trim());
      if (effectiveFrom) formData.append('effectiveFrom', effectiveFrom);
      if (effectiveTo) formData.append('effectiveTo', effectiveTo);
      formData.append('lunchAfterPeriod', String(defaultLunchAfterPeriod));
      formData.append('activateOnCommit', String(activateOnCommit));

      const res = await uploadImport(formData).unwrap();
      setActiveJobId(res.id);
      setSuccessMsg(
        `File staged successfully: ${res.totalRows} rows parsed (${res.validRows} valid, ${res.errorRows} errors).`,
      );
    } catch (err: any) {
      setErrorMsg(
        err?.data?.message || err?.message || 'Failed to upload timetable spreadsheet.',
      );
    }
  };

  const handleOpenEditRow = (row: ImportRowResponse) => {
    setEditingRow(row);
    const initial: Record<string, string> = {};
    for (const [key, val] of Object.entries(row.raw || {})) {
      initial[key] = String(val ?? '');
    }
    setEditFields(initial);
  };

  const handleSaveRow = async () => {
    if (!activeJobId || !editingRow) return;
    try {
      await updateRow({
        jobId: activeJobId,
        rowId: editingRow.id,
        rawData: editFields,
      }).unwrap();
      setEditingRow(null);
      refetchRows();
      refetchJob();
    } catch (err: any) {
      alert(err?.data?.message || 'Failed to update row.');
    }
  };

  const handleRemoveRow = async (rowId: string) => {
    if (!activeJobId) return;
    if (!confirm('Are you sure you want to remove this row from the import batch?')) return;
    try {
      await removeRow({ jobId: activeJobId, rowId }).unwrap();
      refetchRows();
      refetchJob();
    } catch (err: any) {
      alert(err?.data?.message || 'Failed to remove row.');
    }
  };

  const handleCommit = async () => {
    if (!activeJobId) return;
    if (
      !confirm(
        'Commit these timetable slots? This will activate the timetables and schedule upcoming lectures.',
      )
    ) {
      return;
    }
    try {
      await commitImport(activeJobId).unwrap();
      refetchJob();
    } catch (err: any) {
      alert(err?.data?.message || 'Failed to commit import job.');
    }
  };

  const handleCancelJob = async () => {
    if (!activeJobId) return;
    if (!confirm('Are you sure you want to cancel this staged import?')) return;
    try {
      await cancelImport(activeJobId).unwrap();
      setActiveJobId(null);
      setFile(null);
    } catch (err: any) {
      alert(err?.data?.message || 'Failed to cancel import job.');
    }
  };

  return (
    <div className="space-y-6 max-w-7xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2.5">
            <FileSpreadsheet className="w-6 h-6 text-indigo-400" />
            <span>Timetable Import Wizard</span>
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Bulk ingest and validate weekly timetable patterns from CSV / Excel spreadsheets.
          </p>
        </div>

        {/* Tab Controls */}
        <div className="flex items-center gap-1 bg-slate-900 border border-slate-800 p-1 rounded-xl">
          <button
            onClick={() => setActiveTab('wizard')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-2 ${
              activeTab === 'wizard'
                ? 'bg-indigo-600 text-white shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import Flow</span>
          </button>
          <button
            onClick={() => {
              setActiveTab('history');
              refetchHistory();
            }}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-2 ${
              activeTab === 'history'
                ? 'bg-indigo-600 text-white shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Import History</span>
          </button>
        </div>
      </div>

      {activeTab === 'history' ? (
        <div className="bg-slate-900/40 rounded-2xl border border-slate-800/80 overflow-hidden shadow-xl">
          <div className="p-4 border-b border-slate-800/80 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Previous Timetable Import Jobs</h3>
            <button
              onClick={() => refetchHistory()}
              className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
              title="Refresh"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-300">
              <thead className="bg-slate-950/60 text-xs font-semibold text-slate-400 uppercase tracking-wider border-b border-slate-800/80">
                <tr>
                  <th className="py-3 px-6">Date</th>
                  <th className="py-3 px-6">File Name</th>
                  <th className="py-3 px-6">Total Rows</th>
                  <th className="py-3 px-6">Valid / Error</th>
                  <th className="py-3 px-6">Status</th>
                  <th className="py-3 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {(jobsHistory?.items || []).map((job) => (
                  <tr key={job.id} className="hover:bg-slate-850/40 transition">
                    <td className="py-3 px-6 text-xs font-mono text-slate-400">
                      {new Date(job.createdAt).toLocaleString()}
                    </td>
                    <td className="py-3 px-6 text-slate-200 font-medium">
                      {job.fileName || 'Timetable File'}
                    </td>
                    <td className="py-3 px-6 font-mono">{job.totalRows}</td>
                    <td className="py-3 px-6 text-xs font-mono">
                      <span className="text-emerald-400 font-bold">{job.validRows}</span> /{' '}
                      <span className="text-rose-400 font-bold">{job.errorRows}</span>
                    </td>
                    <td className="py-3 px-6">
                      <span
                        className={`text-xs px-2.5 py-0.5 rounded-full font-semibold border ${
                          job.status === ImportJobStatus.COMPLETED
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                            : job.status === ImportJobStatus.STAGED
                            ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                            : job.status === ImportJobStatus.COMMITTING
                            ? 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30 animate-pulse'
                            : 'bg-slate-800 text-slate-400 border-slate-700'
                        }`}
                      >
                        {job.status}
                      </span>
                    </td>
                    <td className="py-3 px-6 text-right">
                      {job.status === ImportJobStatus.STAGED && (
                        <button
                          onClick={() => {
                            setActiveJobId(job.id);
                            setActiveTab('wizard');
                          }}
                          className="px-3 py-1 bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 rounded-lg text-xs font-semibold cursor-pointer"
                        >
                          Resume Review
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Upload Form Step */}
          {!activeJobId ? (
            <div className="bg-slate-900/40 rounded-2xl border border-slate-800/80 p-8 shadow-xl max-w-2xl mx-auto">
              <h2 className="text-base font-bold text-white mb-2 flex items-center gap-2">
                <Upload className="w-5 h-5 text-indigo-400" />
                <span>Upload Timetable Spreadsheet</span>
              </h2>
              <p className="text-xs text-slate-400 mb-6">
                Upload a CSV or XLSX spreadsheet containing day, period number, batch
                code, subject code, and faculty email.
              </p>

              {errorMsg && (
                <div className="mb-4 p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-400 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {successMsg && (
                <div className="mb-4 p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-emerald-400 text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{successMsg}</span>
                </div>
              )}

              <form onSubmit={handleUpload} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Timetable Name
                    </label>
                    <input
                      type="text"
                      value={timetableName}
                      onChange={(e) => setTimetableName(e.target.value)}
                      placeholder="e.g. CSE 14"
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-indigo-500 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Default Lunch After Period
                    </label>
                    <select
                      value={defaultLunchAfterPeriod}
                      onChange={(e) => setDefaultLunchAfterPeriod(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value={4}>Period 4 (Standard 1st lunch)</option>
                      <option value={5}>Period 5 (Standard 2nd lunch)</option>
                      <option value={3}>Period 3</option>
                      <option value={6}>Period 6</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Effective From
                    </label>
                    <input
                      type="date"
                      value={effectiveFrom}
                      onChange={(e) => setEffectiveFrom(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-indigo-500 font-mono cursor-pointer"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Effective To (Optional)
                    </label>
                    <input
                      type="date"
                      value={effectiveTo}
                      onChange={(e) => setEffectiveTo(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-indigo-500 font-mono cursor-pointer"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Timetable Notes (Optional, max 500 chars)
                  </label>
                  <textarea
                    rows={2}
                    value={timetableNotes}
                    onChange={(e) => setTimetableNotes(e.target.value)}
                    maxLength={500}
                    placeholder="e.g. Odd semester 2026-27, branch CSE year 2, group 1"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="checkbox"
                    id="activateOnCommit"
                    checked={activateOnCommit}
                    onChange={(e) => setActivateOnCommit(e.target.checked)}
                    className="rounded border-slate-800 text-indigo-600 focus:ring-0 cursor-pointer"
                  />
                  <label htmlFor="activateOnCommit" className="text-xs text-slate-300 cursor-pointer">
                    Activate timetable on commit (schedules recurring lectures)
                  </label>
                </div>

                <div className="border-2 border-dashed border-slate-700/80 rounded-2xl p-8 text-center hover:border-indigo-500/60 transition bg-slate-950/40">
                  <FileSpreadsheet className="w-12 h-12 text-slate-500 mx-auto mb-3" />
                  <input
                    type="file"
                    accept=".csv,.xlsx"
                    onChange={handleFileChange}
                    className="block w-full text-xs text-slate-400 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-indigo-600 file:text-white hover:file:bg-indigo-500 cursor-pointer"
                  />
                  <p className="text-[11px] text-slate-500 mt-2">
                    Max file size: 5 MB. Supported formats: CSV, XLSX.
                  </p>
                </div>

                {/* CSV Columns Format Guide */}
                <div className="p-4 bg-slate-950/60 border border-slate-800/80 rounded-xl space-y-2 text-xs">
                  <span className="font-semibold text-slate-300">Spreadsheet Columns (Section 3.7):</span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
                    <div>
                      <span className="text-emerald-400 font-semibold">Standard Columns:</span>
                      <ul className="list-disc pl-4 text-slate-400 space-y-0.5 mt-1 font-mono">
                        <li>batch_code <span className="text-slate-500">(e.g. CSE14)</span></li>
                        <li>day <span className="text-slate-500">(1-7 or MON-SUN)</span></li>
                        <li>period <span className="text-slate-500">(1-8)</span></li>
                        <li>periods <span className="text-slate-500">(duration: 1-4, default 1)</span></li>
                        <li>subject_code <span className="text-slate-500">(or short_name)</span></li>
                      </ul>
                    </div>
                    <div>
                      <span className="text-indigo-400 font-semibold">Teacher, Room & Section:</span>
                      <ul className="list-disc pl-4 text-slate-400 space-y-0.5 mt-1 font-mono">
                        <li>teacher <span className="text-slate-500">(initials e.g. SR, NS or email)</span></li>
                        <li>partition <span className="text-slate-500">(e.g. LAB, VA301; blank for batch)</span></li>
                        <li>section <span className="text-slate-500">(e.g. G1, DV1; blank for batch)</span></li>
                        <li>room <span className="text-slate-500">(e.g. KC-204, LAB-3)</span></li>
                        <li>kind <span className="text-slate-500">(THEORY, LAB, TUTORIAL)</span></li>
                      </ul>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    disabled={!file || isUploading}
                    className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-xl shadow-lg shadow-indigo-600/20 transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {isUploading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Upload className="w-4 h-4" />
                    )}
                    <span>Parse & Stage Timetable</span>
                  </button>
                </div>
              </form>
            </div>
          ) : (
            /* Staged Rows Inspection & Commit View */
            <div className="space-y-4">
              {/* Job Status Banner */}
              <div className="bg-slate-900/60 rounded-2xl border border-slate-800/80 p-5 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-base font-bold text-white">
                      Job #{activeJobId.substring(0, 8)}
                    </span>
                    <span
                      className={`text-xs px-2.5 py-0.5 rounded-full font-semibold border ${
                        activeJob?.status === ImportJobStatus.COMPLETED
                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                          : activeJob?.status === ImportJobStatus.STAGED
                          ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                          : activeJob?.status === ImportJobStatus.COMMITTING
                          ? 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30 animate-pulse'
                          : 'bg-slate-800 text-slate-400 border-slate-700'
                      }`}
                    >
                      {activeJob?.status}
                    </span>
                  </div>

                  <p className="text-xs text-slate-400 mt-1">
                    Total: <strong className="text-white">{activeJob?.totalRows}</strong> •
                    Valid: <strong className="text-emerald-400">{activeJob?.validRows}</strong> •
                    Errors: <strong className="text-rose-400">{activeJob?.errorRows}</strong>
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {activeJob?.status === ImportJobStatus.STAGED && (
                    <button
                      onClick={handleRevalidate}
                      disabled={isRevalidating}
                      className="px-3 py-1.5 rounded-xl border border-indigo-500/30 bg-indigo-600/10 hover:bg-indigo-600/20 text-indigo-300 text-xs font-semibold transition cursor-pointer flex items-center gap-1.5"
                      title="Re-validate staged rows against current database rules and group subjects"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isRevalidating ? 'animate-spin' : ''}`} />
                      <span>{isRevalidating ? 'Re-validating...' : 'Re-validate'}</span>
                    </button>
                  )}

                  <button
                    onClick={handleCancelJob}
                    className="px-3 py-1.5 rounded-xl border border-slate-800 hover:bg-slate-800 text-slate-400 hover:text-white text-xs font-semibold transition cursor-pointer"
                  >
                    Cancel Staged Job
                  </button>

                  {activeJob?.status === ImportJobStatus.STAGED && (
                    <button
                      onClick={handleCommit}
                      disabled={isCommitting || (activeJob?.errorRows || 0) > 0}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-xl shadow-lg shadow-emerald-600/20 transition flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      title={
                        (activeJob?.errorRows || 0) > 0
                          ? 'Resolve all errors before committing'
                          : 'Commit and activate timetable slots'
                      }
                    >
                      {isCommitting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      <span>Commit Timetable</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Rows Filter Bar */}
              <div className="flex items-center gap-2 bg-slate-900/40 p-2.5 rounded-xl border border-slate-800">
                <span className="text-xs text-slate-400 font-semibold px-2 uppercase tracking-wider">
                  Filter Rows:
                </span>
                <button
                  onClick={() => setRowStatusFilter('')}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    rowStatusFilter === ''
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  All ({activeJob?.totalRows || 0})
                </button>
                <button
                  onClick={() => setRowStatusFilter(ImportRowStatus.ERROR)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${
                    rowStatusFilter === ImportRowStatus.ERROR
                      ? 'bg-rose-600 text-white'
                      : 'text-rose-400 hover:bg-rose-500/10'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Errors Only ({activeJob?.errorRows || 0})</span>
                </button>
                <button
                  onClick={() => setRowStatusFilter(ImportRowStatus.VALID)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${
                    rowStatusFilter === ImportRowStatus.VALID
                      ? 'bg-emerald-600 text-white'
                      : 'text-emerald-400 hover:bg-emerald-500/10'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Valid Rows ({activeJob?.validRows || 0})</span>
                </button>
              </div>

              {/* Staged Rows Table */}
              <div className="bg-slate-900/40 rounded-2xl border border-slate-800/80 overflow-hidden shadow-xl">
                {loadingRows ? (
                  <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-400">
                    <Loader2 className="w-7 h-7 animate-spin text-indigo-400" />
                    <span className="text-xs">Loading staged timetable rows...</span>
                  </div>
                ) : (rowsData?.items || []).length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs text-slate-300">
                      <thead className="bg-slate-950/80 text-[11px] font-semibold text-slate-400 uppercase tracking-wider border-b border-slate-800">
                        <tr>
                          <th className="py-3 px-3">#</th>
                          <th className="py-3 px-3">Status</th>
                          <th className="py-3 px-3">Batch</th>
                          <th className="py-3 px-3">Day</th>
                          <th className="py-3 px-3">Period</th>
                          <th className="py-3 px-3">Periods</th>
                          <th className="py-3 px-3">Partition</th>
                          <th className="py-3 px-3">Section</th>
                          <th className="py-3 px-3">Subject</th>
                          <th className="py-3 px-3">Teacher</th>
                          <th className="py-3 px-3">Room</th>
                          <th className="py-3 px-3">Kind</th>
                          <th className="py-3 px-3">Errors / Warnings</th>
                          <th className="py-3 px-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60 font-mono text-[11px]">
                        {(rowsData?.items || []).map((row) => {
                          const isError = row.status === ImportRowStatus.ERROR;
                          const raw = row.raw || {};

                          const batchVal = String(raw.batch_code ?? raw.batchCode ?? raw.batch ?? '-');
                          const dayVal = String(raw.day ?? raw.day_of_week ?? raw.dayOfWeek ?? '-');
                          const periodVal = String(raw.period ?? raw.period_number ?? raw.periodNumber ?? '-');
                          const periodsVal = String(raw.periods ?? raw.durationPeriods ?? '1');
                          const partitionVal = String(raw.partition ?? '-');
                          const sectionVal = String(raw.section ?? raw.sub_group ?? raw.subGroup ?? '-');
                          const subjectVal = String(raw.subject_code ?? raw.subjectCode ?? raw.subject ?? '-');
                          const teacherVal = String(raw.teacher ?? raw.teacher_email ?? raw.teacherEmail ?? raw.short_code ?? '-');
                          const roomVal = String(raw.room ?? raw.roomLabel ?? raw.room_label ?? '-');
                          const kindVal = String(raw.kind ?? raw.slot_kind ?? raw.slotKind ?? 'THEORY');

                          return (
                            <tr
                              key={row.id}
                              className={`hover:bg-slate-850/40 transition ${
                                isError ? 'bg-rose-950/10' : ''
                              }`}
                            >
                              <td className="py-2.5 px-3 font-bold text-white">
                                {row.rowNumber}
                              </td>
                              <td className="py-2.5 px-3">
                                {isError ? (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30 font-sans">
                                    <XCircle className="w-3 h-3" />
                                    <span>ERROR</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-sans">
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>VALID</span>
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-white font-bold">
                                {batchVal}
                              </td>
                              <td className="py-2.5 px-3 text-slate-200">
                                {dayVal}
                              </td>
                              <td className="py-2.5 px-3 text-slate-200 font-bold">
                                P{periodVal}
                              </td>
                              <td className="py-2.5 px-3 text-indigo-300">
                                {periodsVal}
                              </td>
                              <td className="py-2.5 px-3 text-slate-300">
                                {partitionVal !== '-' ? (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                                    {partitionVal}
                                  </span>
                                ) : (
                                  <span className="text-slate-500">-</span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-slate-300">
                                {sectionVal !== '-' ? (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold">
                                    {sectionVal}
                                  </span>
                                ) : (
                                  <span className="text-slate-500">-</span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-amber-300 font-bold">
                                {subjectVal}
                              </td>
                              <td className="py-2.5 px-3 text-slate-300">
                                {teacherVal}
                              </td>
                              <td className="py-2.5 px-3 text-slate-300">
                                {roomVal !== '-' ? (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                                    {roomVal}
                                  </span>
                                ) : (
                                  <span className="text-slate-500">-</span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-slate-400 text-[10px]">
                                {kindVal}
                              </td>
                              <td className="py-2.5 px-3 text-rose-400 font-sans max-w-xs">
                                {row.errors && row.errors.length > 0 ? (
                                  <ul className="list-disc pl-4 space-y-1">
                                    {row.errors.map((err, i) => {
                                      const isGroupError =
                                        err.code === 'SUBJECT_NOT_IN_GROUP' ||
                                        err.message?.includes('not in the subject list for group');
                                      return (
                                        <li key={i} className="text-xs">
                                          {isGroupError ? (
                                            <div className="space-y-1">
                                              <span className="text-rose-300 font-medium">
                                                Subject not in batch's group list. Add to group or change subject in CSV.
                                              </span>
                                              <div>
                                                <Link
                                                  to="/batch-groups?tab=curriculum"
                                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-400 hover:text-indigo-300 underline"
                                                >
                                                  <span>Manage Group Subjects &rarr;</span>
                                                </Link>
                                              </div>
                                            </div>
                                          ) : (
                                            <span>{err.message || String(err)}</span>
                                          )}
                                        </li>
                                      );
                                    })}
                                  </ul>
                                ) : (
                                  <span className="text-slate-500 italic">None</span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right">
                                <div className="flex items-center justify-end gap-1">
                                  <button
                                    onClick={() => handleOpenEditRow(row)}
                                    className="p-1 text-slate-400 hover:text-white rounded hover:bg-slate-800 transition cursor-pointer"
                                    title="Edit Row Values"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={() => handleRemoveRow(row.id)}
                                    className="p-1 text-slate-500 hover:text-rose-400 rounded hover:bg-slate-800 transition cursor-pointer"
                                    title="Remove Row"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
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
                    <p>No staged rows found.</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Inline Edit Row Modal */}
          {editingRow && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
              <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-4">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <h2 className="text-base font-bold text-white">
                    Edit Staged Row #{editingRow.rowNumber}
                  </h2>
                  <button
                    onClick={() => setEditingRow(null)}
                    className="p-1 text-slate-400 hover:text-white rounded"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="space-y-3 max-h-[60vh] overflow-y-auto">
                  {Object.entries(editFields).map(([key, value]) => (
                    <div key={key}>
                      <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1 font-mono">
                        {key}
                      </label>
                      <input
                        type="text"
                        value={value}
                        onChange={(e) =>
                          setEditFields((prev) => ({
                            ...prev,
                            [key]: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-white focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                  ))}
                </div>

                <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
                  <button
                    onClick={() => setEditingRow(null)}
                    className="px-4 py-2 text-xs text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleSaveRow}
                    disabled={isUpdatingRow}
                    className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl shadow-md transition flex items-center gap-2"
                  >
                    {isUpdatingRow && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Save & Re-validate</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
