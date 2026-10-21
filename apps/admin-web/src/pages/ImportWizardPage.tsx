import React, { useState } from 'react';
import {
  FileSpreadsheet,
  Upload,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Edit2,
  Trash2,
  Download,
  Loader2,
  X,
  RefreshCw,
  FileText,
  History,
  Search,
  GraduationCap,
} from 'lucide-react';
import {
  useStageImportMutation,
  useGetImportJobsQuery,
  useGetImportJobQuery,
  useGetImportRowsQuery,
  useGetBatchesQuery,
  useUpdateImportRowMutation,
  useRemoveImportRowMutation,
  useCommitImportMutation,
  useCancelImportMutation,
  useRetrieveImportCredentialsMutation,
} from '../api/apiSlice';
import {
  ImportJobType,
  ImportJobStatus,
  ImportRowStatus,
  formatAcademicYear,
  type ImportRowResponse,
} from '@xconnect/contracts';

function sanitizeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? '');
  const neutralized = /^[=+\-@]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export const ImportWizardPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'wizard' | 'history'>('wizard');
  const [importType, setImportType] = useState<ImportJobType>(ImportJobType.STUDENTS);
  const [file, setFile] = useState<File | null>(null);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [rowStatusFilter, setRowStatusFilter] = useState<ImportRowStatus | ''>('');
  const [rowSearch, setRowSearch] = useState('');
  const [skipErrors, setSkipErrors] = useState(false);
  const [editingRow, setEditingRow] = useState<ImportRowResponse | null>(null);
  const [editFields, setEditFields] = useState<Record<string, string>>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showCredWarningModal, setShowCredWarningModal] = useState(false);

  // Queries & Mutations
  const { data: jobsData, refetch: refetchJobs } = useGetImportJobsQuery();
  const { data: activeJob, refetch: refetchJob } = useGetImportJobQuery(activeJobId || '', {
    skip: !activeJobId,
  });

  // Progress polling while staging or committing
  React.useEffect(() => {
    if (!activeJobId) return;
    if (activeJob?.status === ImportJobStatus.COMMITTING) {
      const timer = setTimeout(() => {
        refetchJob();
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [activeJob?.status, activeJobId, refetchJob]);
  const { data: rowsData, isLoading: loadingRows, refetch: refetchRows } = useGetImportRowsQuery(
    {
      jobId: activeJobId || '',
      status: (rowStatusFilter as ImportRowStatus) || undefined,
    },
    { skip: !activeJobId },
  );

  const { data: batchesData } = useGetBatchesQuery({ pageSize: 100 });

  const [stageImport, { isLoading: staging }] = useStageImportMutation();
  const [updateRow, { isLoading: updatingRow }] = useUpdateImportRowMutation();
  const [removeRow, { isLoading: removingRow }] = useRemoveImportRowMutation();
  const [commitImport, { isLoading: committing }] = useCommitImportMutation();
  const [cancelImport, { isLoading: cancelling }] = useCancelImportMutation();
  const [retrieveCreds, { isLoading: retrievingCreds }] = useRetrieveImportCredentialsMutation();

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.[0]) {
      setFile(e.target.files[0]);
      setErrorMessage(null);
    }
  };

  const handleStage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setErrorMessage(null);

    try {
      const typeParam = importType === ImportJobType.STUDENTS ? 'students' : 'teachers';
      const result = await stageImport({ type: typeParam, file }).unwrap();
      setActiveJobId(result.id);
      setFile(null);
    } catch (err: any) {
      setErrorMessage(err?.data?.message || err?.data?.code || 'Failed to upload and stage file.');
    }
  };

  const handleOpenEditRow = (row: ImportRowResponse) => {
    setEditingRow(row);
    const existing = (row.normalized || row.raw || {}) as Record<string, any>;
    const stringMap: Record<string, string> = {};
    Object.entries(existing).forEach(([k, v]) => {
      stringMap[k] = v !== null && v !== undefined ? String(v) : '';
    });
    setEditFields(stringMap);
  };

  const handleSaveEditRow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeJobId || !editingRow) return;

    try {
      await updateRow({
        jobId: activeJobId,
        rowId: editingRow.id,
        fields: editFields,
      }).unwrap();
      setEditingRow(null);
      refetchJob();
      refetchRows();
    } catch (err: any) {
      alert(err?.data?.message || 'Failed to update row');
    }
  };

  const handleRemoveRow = async (rowId: string) => {
    if (!activeJobId) return;
    try {
      await removeRow({ jobId: activeJobId, rowId }).unwrap();
      refetchJob();
      refetchRows();
    } catch (err: any) {
      alert(err?.data?.message || 'Failed to remove row');
    }
  };

  const handleCommit = async () => {
    if (!activeJobId) return;
    try {
      await commitImport({ jobId: activeJobId, skipErrorRows: skipErrors }).unwrap();
      refetchJob();
      refetchJobs();
    } catch (err: any) {
      alert(err?.data?.message || err?.data?.code || 'Commit failed');
    }
  };

  const handleCancel = async () => {
    if (!activeJobId || !confirm('Cancel this import job?')) return;
    try {
      await cancelImport({ jobId: activeJobId }).unwrap();
      refetchJob();
      refetchJobs();
    } catch (err: any) {
      alert(err?.data?.message || 'Cancel failed');
    }
  };

  const handleDownloadCredentials = () => {
    setShowCredWarningModal(true);
  };

  const executeDownloadCredentials = async () => {
    if (!activeJobId) return;
    try {
      const res = await retrieveCreds({ jobId: activeJobId }).unwrap();
      setShowCredWarningModal(false);
      if (!res.credentials?.length) {
        alert('No credentials available or already retrieved.');
        return;
      }

      // Build CSV with formula injection neutralization (=, +, -, @)
      const headers = ['Row Number', 'Name', 'Email', 'Temporary Password'];
      const rows = res.credentials.map((c) => [
        sanitizeCsvCell(c.rowNumber),
        sanitizeCsvCell(c.name),
        sanitizeCsvCell(c.email),
        sanitizeCsvCell(c.temporaryPassword),
      ]);
      const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `xconnect-teacher-credentials-${activeJobId.slice(0, 8)}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err: any) {
      alert(err?.data?.message || 'Credential export failed');
    }
  };

  // Filter rows client-side by text search query
  const filteredRows = (rowsData?.items || []).filter((r) => {
    if (!rowSearch.trim()) return true;
    const q = rowSearch.toLowerCase();
    const payload = (r.normalized || r.raw || {}) as Record<string, any>;
    const inPayload = Object.values(payload).some((val) =>
      String(val).toLowerCase().includes(q),
    );
    const inErrors = r.errors?.some(
      (e) => e.message.toLowerCase().includes(q) || e.field.toLowerCase().includes(q),
    );
    const inRowNumber = String(r.rowNumber).includes(q);
    return inPayload || inErrors || inRowNumber;
  });

  return (
    <div className="space-y-6 max-w-7xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2.5">
            <FileSpreadsheet className="w-6 h-6 text-indigo-400" />
            <span>Bulk Roster Import Wizard</span>
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Stage, validate, review, edit inline, and commit hundreds of students or teachers via CSV/Excel.
          </p>
        </div>

        {/* Tab Controls */}
        <div className="flex items-center gap-1 bg-slate-900 border border-slate-800 p-1 rounded-xl">
          <button
            onClick={() => setActiveTab('wizard')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              activeTab === 'wizard' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Active Import Wizard
          </button>
          <button
            onClick={() => {
              setActiveTab('history');
              refetchJobs();
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'history' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Job History</span>
          </button>
        </div>
      </div>

      {activeTab === 'history' ? (
        /* History View */
        <div className="rounded-2xl bg-slate-900/60 border border-slate-800/80 overflow-hidden p-6">
          <h2 className="text-base font-semibold text-white mb-4">Past Import Jobs</h2>
          {jobsData?.items?.length ? (
            <div className="divide-y divide-slate-800">
              {jobsData.items.map((job) => (
                <div
                  key={job.id}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-semibold text-sm text-slate-100 flex items-center gap-2">
                      <FileText className="w-4 h-4 text-indigo-400" />
                      <span>{job.fileName}</span>
                      <span className="text-xs px-2 py-0.5 rounded font-mono bg-slate-800 text-slate-300">
                        {job.type}
                      </span>
                    </div>
                    <div className="text-xs text-slate-400 mt-1">
                      {new Date(job.createdAt).toLocaleString()} • {job.totalRows} rows (
                      <span className="text-emerald-400">{job.validRows} valid</span>,{' '}
                      <span className="text-red-400">{job.errorRows} errors</span>)
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <span
                      className={`text-xs px-2.5 py-1 rounded-full font-medium ${
                        job.status === 'COMPLETED'
                          ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                          : job.status === 'CANCELLED'
                          ? 'bg-red-500/10 text-red-400 border border-red-500/20'
                          : 'bg-indigo-500/10 text-indigo-400 border border-indigo-500/20'
                      }`}
                    >
                      {job.status}
                    </span>
                    <button
                      onClick={() => {
                        setActiveJobId(job.id);
                        setActiveTab('wizard');
                      }}
                      className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 transition cursor-pointer"
                    >
                      Open Job
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-12 text-center text-sm text-slate-500">No import jobs recorded.</div>
          )}
        </div>
      ) : (
        /* Wizard View */
        <div className="space-y-6">
          {/* Step 1: Upload If No Active Job */}
          {!activeJobId ? (
            <div className="p-8 rounded-2xl bg-slate-900/60 border border-slate-800/80 max-w-2xl mx-auto">
              <h2 className="text-lg font-bold text-white mb-1">Step 1: Upload Roster File</h2>
              <p className="text-xs text-slate-400 mb-6">
                Choose roster type and select a .csv or .xlsx file containing student or teacher entries.
              </p>

              {errorMessage && (
                <div className="mb-6 p-3.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <form onSubmit={handleStage} className="space-y-5">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
                    Select Target Entity
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setImportType(ImportJobType.STUDENTS)}
                      className={`p-3.5 rounded-xl border text-sm font-medium transition cursor-pointer text-left ${
                        importType === ImportJobType.STUDENTS
                          ? 'bg-indigo-600/20 border-indigo-500 text-indigo-300'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <div className="font-semibold text-white">Students Roster</div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        Admission #, Name, Email, Phone, BatchCode
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setImportType(ImportJobType.TEACHERS)}
                      className={`p-3.5 rounded-xl border text-sm font-medium transition cursor-pointer text-left ${
                        importType === ImportJobType.TEACHERS
                          ? 'bg-indigo-600/20 border-indigo-500 text-indigo-300'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <div className="font-semibold text-white">Faculty Members</div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        Name, Email, EmployeeId, Phone
                      </div>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
                    Spreadsheet File (.csv or .xlsx)
                  </label>
                  <label className="border-2 border-dashed border-slate-700 hover:border-indigo-500/80 rounded-2xl p-8 flex flex-col items-center justify-center cursor-pointer bg-slate-950/40 hover:bg-slate-950/70 transition group">
                    <Upload className="w-8 h-8 text-slate-400 group-hover:text-indigo-400 group-hover:scale-110 transition" />
                    <span className="text-sm font-medium text-slate-200 mt-3">
                      {file ? file.name : 'Click to select or drag and drop file'}
                    </span>
                    <span className="text-xs text-slate-500 mt-1">
                      {file ? `${(file.size / 1024).toFixed(1)} KB` : 'CSV or XLSX up to 5 MB'}
                    </span>
                    <input
                      type="file"
                      accept=".csv,.xlsx"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={!file || staging}
                  className="w-full py-3 bg-indigo-600 hover:bg-indigo-500 text-white font-medium rounded-xl shadow-lg shadow-indigo-600/30 flex items-center justify-center gap-2 transition disabled:opacity-50 cursor-pointer text-sm"
                >
                  {staging ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Parsing & Staging Roster...</span>
                    </>
                  ) : (
                    <span>Upload & Stage Rows</span>
                  )}
                </button>
              </form>
            </div>
          ) : (
            /* Active Job Dashboard */
            <div className="space-y-6">
              {/* Job Status Banner */}
              <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5">
                    <span className="text-xs px-2.5 py-0.5 rounded-full font-semibold uppercase bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                      {activeJob?.type}
                    </span>
                    <h2 className="text-lg font-bold text-white">{activeJob?.fileName}</h2>
                    <span
                      className={`text-xs px-2.5 py-0.5 rounded-full font-medium ${
                        activeJob?.status === 'COMPLETED'
                          ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                          : activeJob?.status === 'CANCELLED'
                          ? 'bg-red-500/10 text-red-400 border border-red-500/20'
                          : 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/20'
                      }`}
                    >
                      {activeJob?.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">
                    Job ID: <span className="font-mono">{activeJob?.id}</span> • Uploaded by{' '}
                    {activeJob?.uploadedBy}
                  </p>
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    onClick={() => {
                      refetchJob();
                      refetchRows();
                    }}
                    className="p-2 text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-xl transition cursor-pointer"
                    title="Refresh Data"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setActiveJobId(null)}
                    className="px-3.5 py-2 text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 rounded-xl transition cursor-pointer"
                  >
                    Close / New Job
                  </button>
                </div>
              </div>

              {/* Row Stats Counters */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800">
                  <span className="text-xs text-slate-400">Total Rows</span>
                  <p className="text-2xl font-bold text-white mt-1">{activeJob?.totalRows ?? 0}</p>
                </div>
                <div className="p-4 rounded-xl bg-slate-900/60 border border-emerald-500/20">
                  <span className="text-xs text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Valid Rows</span>
                  </span>
                  <p className="text-2xl font-bold text-emerald-300 mt-1">
                    {activeJob?.validRows ?? 0}
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-slate-900/60 border border-red-500/20">
                  <span className="text-xs text-red-400 flex items-center gap-1">
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Error Rows</span>
                  </span>
                  <p className="text-2xl font-bold text-red-300 mt-1">{activeJob?.errorRows ?? 0}</p>
                </div>
                <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800">
                  <span className="text-xs text-slate-400">Removed Rows</span>
                  <p className="text-2xl font-bold text-slate-400 mt-1">
                    {activeJob?.removedRows ?? 0}
                  </p>
                </div>
              </div>

              {/* Commit Controls or Completed Banner */}
              {activeJob?.status === 'STAGED' && (
                <div className="p-5 rounded-2xl bg-indigo-950/40 border border-indigo-500/30 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={skipErrors}
                        onChange={(e) => setSkipErrors(e.target.value === 'true' || e.target.checked)}
                        className="w-4 h-4 rounded border-slate-700 bg-slate-950 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                      />
                      <span>
                        Skip error rows and commit only valid records (
                        {activeJob.validRows} rows)
                      </span>
                    </label>
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      onClick={handleCancel}
                      disabled={cancelling}
                      className="px-4 py-2 text-xs font-medium text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-xl transition cursor-pointer"
                    >
                      Cancel Job
                    </button>
                    <button
                      onClick={handleCommit}
                      disabled={
                        committing ||
                        (activeJob.errorRows > 0 && !skipErrors) ||
                        activeJob.validRows === 0
                      }
                      className="px-5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl shadow-lg shadow-indigo-600/30 transition disabled:opacity-50 flex items-center gap-2 cursor-pointer"
                    >
                      {committing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Commit Import</span>
                    </button>
                  </div>
                </div>
              )}

              {activeJob?.status === 'COMPLETED' && (
                <div className="p-5 rounded-2xl bg-emerald-950/40 border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-bold text-emerald-400 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Import Successfully Committed</span>
                    </h3>
                    <p className="text-xs text-slate-300 mt-1">
                      Inserted {activeJob.insertedRows} • Updated {activeJob.updatedRows} • Failed{' '}
                      {activeJob.failedRows}
                    </p>
                  </div>

                  {activeJob.type === ImportJobType.TEACHERS && (
                    <button
                      onClick={handleDownloadCredentials}
                      disabled={retrievingCreds}
                      className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-xl shadow-md transition flex items-center gap-2 cursor-pointer"
                    >
                      {retrievingCreds ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>Download Temporary Passwords (.CSV)</span>
                    </button>
                  )}
                </div>
              )}

              {/* Rows Filter Bar & Real-time Search */}
              <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800/80 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider shrink-0">
                    Filter:
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => setRowStatusFilter('')}
                      className={`px-3 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                        rowStatusFilter === ''
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      All ({activeJob?.totalRows ?? 0})
                    </button>
                    <button
                      onClick={() => setRowStatusFilter(ImportRowStatus.ERROR)}
                      className={`px-3 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                        rowStatusFilter === ImportRowStatus.ERROR
                          ? 'bg-red-600 text-white'
                          : 'text-red-400 hover:text-red-300'
                      }`}
                    >
                      Errors ({activeJob?.errorRows ?? 0})
                    </button>
                    <button
                      onClick={() => setRowStatusFilter(ImportRowStatus.VALID)}
                      className={`px-3 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                        rowStatusFilter === ImportRowStatus.VALID
                          ? 'bg-emerald-600 text-white'
                          : 'text-emerald-400 hover:text-emerald-300'
                      }`}
                    >
                      Valid ({activeJob?.validRows ?? 0})
                    </button>
                  </div>
                </div>

                {/* Real-time search across staged rows */}
                <div className="relative min-w-[240px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={rowSearch}
                    onChange={(e) => setRowSearch(e.target.value)}
                    placeholder="Search staged rows by name, admission #, email..."
                    className="w-full pl-8 pr-3 py-1 bg-slate-950 border border-slate-700/80 rounded-lg text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                  />
                </div>
              </div>

              {/* Rows Table */}
              <div className="rounded-2xl bg-slate-900/60 border border-slate-800/80 overflow-hidden">
                {loadingRows ? (
                  <div className="py-16 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
                    <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
                    <span>Loading staged rows...</span>
                  </div>
                ) : filteredRows.length ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm text-slate-300">
                      <thead className="text-xs uppercase bg-slate-950/60 text-slate-400 border-b border-slate-800">
                        <tr>
                          <th className="px-4 py-3 font-semibold">Row #</th>
                          <th className="px-4 py-3 font-semibold">Status</th>
                          <th className="px-4 py-3 font-semibold">Data Payload</th>
                          <th className="px-4 py-3 font-semibold">Validation Notes</th>
                          <th className="px-4 py-3 font-semibold text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {filteredRows.map((r) => {
                          const payload = (r.normalized || r.raw || {}) as Record<string, any>;
                          return (
                            <tr key={r.id} className="hover:bg-slate-800/30 transition">
                              <td className="px-4 py-3 font-mono text-xs text-slate-400">
                                {r.rowNumber}
                              </td>
                              <td className="px-4 py-3">
                                <span
                                  className={`text-[11px] px-2 py-0.5 rounded font-semibold uppercase ${
                                    r.status === ImportRowStatus.VALID
                                      ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                                      : r.status === ImportRowStatus.ERROR
                                      ? 'bg-red-500/10 text-red-400 border border-red-500/20'
                                      : 'bg-slate-800 text-slate-400'
                                  }`}
                                >
                                  {r.status}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-xs">
                                <div className="max-w-md font-mono truncate text-slate-300">
                                  {Object.entries(payload)
                                    .map(([k, v]) => `${k}: ${v}`)
                                    .join(' | ')}
                                </div>
                              </td>
                              <td className="px-4 py-3 text-xs">
                                {r.errors?.length ? (
                                  <div className="space-y-0.5">
                                    {r.errors.map((err, i) => (
                                      <div key={i} className="text-red-400">
                                        <span className="font-semibold">{err.field}:</span>{' '}
                                        {err.message}
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <span className="text-emerald-400 text-xs">Ready to commit</span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-right">
                                {activeJob?.status === 'STAGED' && (
                                  <div className="flex items-center justify-end gap-1">
                                    <button
                                      onClick={() => handleOpenEditRow(r)}
                                      disabled={updatingRow}
                                      className="p-1 text-slate-400 hover:text-indigo-400 hover:bg-slate-800 rounded transition cursor-pointer"
                                      title="Edit Row"
                                    >
                                      <Edit2 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      onClick={() => handleRemoveRow(r.id)}
                                      disabled={removingRow}
                                      className="p-1 text-slate-400 hover:text-red-400 hover:bg-slate-800 rounded transition cursor-pointer"
                                      title="Remove Row"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="py-12 text-center text-slate-500 text-sm">
                    No rows match this filter or search query.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Edit Row Modal */}
          {editingRow && (
            <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl relative max-h-[85vh] overflow-y-auto">
                <button
                  onClick={() => setEditingRow(null)}
                  className="absolute top-4 right-4 text-slate-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
                <h2 className="text-lg font-bold text-white mb-1">
                  Edit Row #{editingRow.rowNumber}
                </h2>
                <p className="text-xs text-slate-400 mb-4">
                  Update payload attributes to correct validation errors before committing.
                </p>

                {/* Validation errors summary banner */}
                {editingRow.errors?.length ? (
                  <div className="p-3 mb-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs">
                    <div className="font-semibold flex items-center gap-1.5 mb-1 text-red-300">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>Validation Errors</span>
                    </div>
                    <ul className="list-disc list-inside space-y-0.5">
                      {editingRow.errors.map((e, idx) => (
                        <li key={idx}>
                          <span className="font-semibold">{e.field}:</span> {e.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <form onSubmit={handleSaveEditRow} className="space-y-3.5">
                  {Object.keys(editFields).map((fieldKey) => {
                    const isBatchField =
                      fieldKey.toLowerCase() === 'batchcode' ||
                      fieldKey.toLowerCase() === 'batch';
                    const fieldError = editingRow.errors?.find(
                      (e) => e.field.toLowerCase() === fieldKey.toLowerCase(),
                    );

                    return (
                      <div key={fieldKey} className="space-y-1">
                        <div className="flex items-center justify-between">
                          <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider">
                            {fieldKey}
                          </label>
                          {fieldError && (
                            <span className="text-[11px] text-red-400 font-medium">
                              {fieldError.message}
                            </span>
                          )}
                        </div>

                        {/* If field is batchCode, provide existing active batch dropdown selector */}
                        {isBatchField && batchesData?.items?.length ? (
                          <div className="space-y-1.5 mb-1.5 p-2 rounded-lg bg-indigo-950/30 border border-indigo-500/30">
                            <label className="text-[11px] text-indigo-300 font-medium flex items-center gap-1">
                              <GraduationCap className="w-3.5 h-3.5" />
                              <span>Select from existing active batches:</span>
                            </label>
                            <select
                              onChange={(e) => {
                                if (e.target.value) {
                                  setEditFields((prev) => ({
                                    ...prev,
                                    [fieldKey]: e.target.value,
                                  }));
                                }
                              }}
                              className="w-full px-2.5 py-1.5 bg-slate-950 border border-indigo-500/40 rounded-lg text-slate-100 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            >
                              <option value="">Choose active batch to auto-fill...</option>
                              {batchesData.items.map((b) => (
                                <option key={b.id} value={b.code}>
                                  {b.code} ({formatAcademicYear(b.year)})
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : null}

                        <input
                          type="text"
                          value={editFields[fieldKey] || ''}
                          onChange={(e) =>
                            setEditFields((prev) => ({ ...prev, [fieldKey]: e.target.value }))
                          }
                          className={`w-full px-3 py-2 rounded-xl text-slate-100 text-sm focus:outline-none focus:ring-2 ${
                            fieldError
                              ? 'bg-red-950/20 border border-red-500/80 focus:ring-red-500/50'
                              : 'bg-slate-950 border border-slate-700/80 focus:ring-indigo-500/50'
                          }`}
                        />
                      </div>
                    );
                  })}

                  <div className="flex justify-end gap-3 pt-3">
                    <button
                      type="button"
                      onClick={() => setEditingRow(null)}
                      className="px-4 py-2 text-sm text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={updatingRow}
                      className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl shadow-md transition disabled:opacity-50 flex items-center gap-2 cursor-pointer"
                    >
                      {updatingRow && <Loader2 className="w-4 h-4 animate-spin" />}
                      <span>Save & Re-validate</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* Teacher Credentials Retrieval Warning Modal */}
          {showCredWarningModal && (
            <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="w-full max-w-md bg-slate-900 border border-amber-500/30 rounded-2xl p-6 shadow-2xl relative">
                <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center mb-4">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <h2 className="text-lg font-bold text-white mb-2">
                  One-Time Credential Retrieval Warning
                </h2>
                <p className="text-xs text-slate-300 mb-4 leading-relaxed">
                  Faculty temporary credentials can only be retrieved <strong>ONCE</strong> from the server for security reasons. Once retrieved, they are permanently purged from the database and cannot be re-downloaded.
                </p>
                <p className="text-xs text-amber-300 font-medium mb-6 bg-amber-500/10 border border-amber-500/20 p-3 rounded-xl">
                  Ensure you immediately download and securely store this CSV file.
                </p>

                <div className="flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setShowCredWarningModal(false)}
                    className="px-4 py-2 text-xs text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={retrievingCreds}
                    onClick={executeDownloadCredentials}
                    className="px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-500 rounded-xl shadow-md transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {retrievingCreds ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    <span>Confirm & Download CSV</span>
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
