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
  Download,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import {
  usePreviewAcademicImportMutation,
  useUploadAcademicImportMutation,
  useGetAcademicImportJobsQuery,
  useGetAcademicImportJobQuery,
  useGetAcademicImportSummaryQuery,
  useGetAcademicImportRowsQuery,
  useUpdateAcademicImportRowMutation,
  useRemoveAcademicImportRowMutation,
  useRemoveAcademicImportErrorRowsMutation,
  useCommitAcademicImportMutation,
  useCancelAcademicImportMutation,
  useRevalidateAcademicImportMutation,
} from '../api/apiSlice';
import {
  ImportJobStatus,
  ImportPlannedAction,
  ImportRowStatus,
  type ImportPreviewResponse,
  type ImportRowResponse,
} from '@xconnect/contracts';
import { ColumnMappingPanel } from '../components/imports/ColumnMappingPanel';
import {
  ImportSummaryAndFilterBar,
  type RowFilterState,
} from '../components/imports/ImportSummaryAndFilterBar';

const TIMETABLE_CANONICAL_FIELDS = [
  'batch_code',
  'day',
  'period',
  'periods',
  'subject_code',
  'teacher',
  'kind',
  'partition',
  'section',
  'room',
] as const;

const DEFAULT_FILTERS: RowFilterState = {
  status: '',
  plannedAction: '',
  errorCode: '',
  errorField: '',
  search: '',
  sortBy: 'rowNumber',
  sortOrder: 'asc',
  page: 1,
  pageSize: 20,
};

function downloadTimetableTemplate() {
  const csv = [
    'batch_code,day,period,periods,subject_code,teacher,kind,partition,section,room',
    'CSE14,MON,1,1,BCS301,SR,LECTURE,,,KC-204',
    'CSE14,MON,2,2,BCS351,VK,LAB,LAB,G1,LAB-3',
  ].join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', 'timetable-import-template.csv');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

const DAY_NAMES: Record<number, string> = {
  1: 'MON',
  2: 'TUE',
  3: 'WED',
  4: 'THU',
  5: 'FRI',
};

function cellHasError(row: ImportRowResponse, fields: string[]): boolean {
  if (!row.errors?.length) return false;
  return row.errors.some((e) => {
    const f = String(e.field || '').toLowerCase();
    return fields.some((candidate) => candidate.toLowerCase() === f);
  });
}

export const TimetableImportWizardPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'wizard' | 'history'>('wizard');
  const [file, setFile] = useState<File | null>(null);
  const [previewData, setPreviewData] = useState<ImportPreviewResponse | null>(null);
  const [columnMapping, setColumnMapping] = useState<Record<string, string>>({});
  const [selectedSheet, setSelectedSheet] = useState<string | undefined>(undefined);

  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [filters, setFilters] = useState<RowFilterState>(DEFAULT_FILTERS);
  const [editingRow, setEditingRow] = useState<ImportRowResponse | null>(null);
  const [editFields, setEditFields] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [timetableName, setTimetableName] = useState<string>('CSE 14');
  const [timetableNotes, setTimetableNotes] = useState<string>(
    'Odd semester 2026-27, branch CSE year 2, group 1',
  );
  const [effectiveFrom, setEffectiveFrom] = useState<string>('2026-07-27');
  const [effectiveTo, setEffectiveTo] = useState<string>('');
  const [defaultLunchAfterPeriod, setDefaultLunchAfterPeriod] = useState<number>(4);
  const [activateOnCommit, setActivateOnCommit] = useState<boolean>(true);

  const [previewAcademicImport, { isLoading: isPreviewing }] =
    usePreviewAcademicImportMutation();
  const [uploadImport, { isLoading: isUploading }] = useUploadAcademicImportMutation();
  const [updateRow, { isLoading: isUpdatingRow }] = useUpdateAcademicImportRowMutation();
  const [removeRow] = useRemoveAcademicImportRowMutation();
  const [removeErrorRows, { isLoading: isRemovingErrors }] =
    useRemoveAcademicImportErrorRowsMutation();
  const [commitImport, { isLoading: isCommitting }] = useCommitAcademicImportMutation();
  const [cancelImport] = useCancelAcademicImportMutation();
  const [revalidateImport, { isLoading: isRevalidating }] =
    useRevalidateAcademicImportMutation();

  const { data: activeJob, refetch: refetchJob } = useGetAcademicImportJobQuery(
    activeJobId || '',
    { skip: !activeJobId },
  );

  const { data: summaryData, refetch: refetchSummary } = useGetAcademicImportSummaryQuery(
    activeJobId || '',
    { skip: !activeJobId },
  );

  // Poll progress when committing
  useEffect(() => {
    if (!activeJobId) return;
    if (activeJob?.status === ImportJobStatus.COMMITTING) {
      const timer = setTimeout(() => {
        refetchJob();
        refetchSummary();
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [activeJob?.status, activeJobId, refetchJob, refetchSummary]);

  const {
    data: rowsData,
    isLoading: loadingRows,
    refetch: refetchRows,
  } = useGetAcademicImportRowsQuery(
    {
      jobId: activeJobId || '',
      status: (filters.status as ImportRowStatus) || undefined,
      plannedAction: (filters.plannedAction as ImportPlannedAction) || undefined,
      errorCode: filters.errorCode || undefined,
      errorField: filters.errorField || undefined,
      search: filters.search || undefined,
      sortBy: filters.sortBy,
      sortOrder: filters.sortOrder,
      page: filters.page,
      pageSize: filters.pageSize,
    },
    { skip: !activeJobId },
  );

  const { data: jobsHistory, refetch: refetchHistory } = useGetAcademicImportJobsQuery(
    { pageSize: 20 },
    { skip: activeTab !== 'history' },
  );

  const runPreview = async (targetFile: File, sheet?: string) => {
    setErrorMsg(null);
    try {
      const res = await previewAcademicImport({
        file: targetFile,
        sheetName: sheet,
      }).unwrap();
      setPreviewData(res);
      setSelectedSheet(res.selectedSheet);
      setColumnMapping(res.suggestedMapping);
    } catch (err: any) {
      setPreviewData(null);
      setColumnMapping({});
      setErrorMsg(
        err?.data?.message || err?.data?.code || 'Failed to inspect timetable spreadsheet.',
      );
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const picked = e.target.files[0];
      setFile(picked);
      setSelectedSheet(undefined);
      setErrorMsg(null);
      setSuccessMsg(null);
      runPreview(picked);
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
      if (selectedSheet) formData.append('sheetName', selectedSheet);
      if (Object.keys(columnMapping).length > 0) {
        formData.append('columnMapping', JSON.stringify(columnMapping));
      }

      const res = await uploadImport(formData).unwrap();
      setActiveJobId(res.id);
      setFilters(DEFAULT_FILTERS);
      setFile(null);
      setPreviewData(null);
      setColumnMapping({});
      setSuccessMsg(
        `File staged successfully: ${res.totalRows} rows parsed (${res.validRows} valid, ${res.errorRows} errors).`,
      );
    } catch (err: any) {
      setErrorMsg(
        err?.data?.message || err?.message || 'Failed to upload timetable spreadsheet.',
      );
    }
  };

  const handleRevalidate = async () => {
    if (!activeJobId) return;
    try {
      await revalidateImport(activeJobId).unwrap();
      refetchJob();
      refetchSummary();
      refetchRows();
    } catch (err: any) {
      setErrorMsg(err?.data?.message || 'Failed to re-validate staged rows.');
    }
  };

  const handleOpenEditRow = (row: ImportRowResponse) => {
    setEditingRow(row);
    const raw = (row.raw || {}) as Record<string, any>;
    const initial: Record<string, string> = {};

    for (const field of TIMETABLE_CANONICAL_FIELDS) {
      initial[field] = raw[field] !== undefined && raw[field] !== null ? String(raw[field]) : '';
    }

    // Preserve any existing extra raw keys (e.g. teacher_email) if populated
    for (const [key, val] of Object.entries(raw)) {
      if (!(key in initial)) {
        initial[key] = String(val ?? '');
      }
    }

    setEditFields(initial);
  };

  const handleSaveRow = async (e: React.FormEvent) => {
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
      refetchSummary();
      refetchRows();
    } catch (err: any) {
      alert(err?.data?.message || 'Failed to update row.');
    }
  };

  const handleRemoveRow = async (rowId: string) => {
    if (!activeJobId) return;
    if (!confirm('Are you sure you want to remove this row from the import batch?')) return;
    try {
      await removeRow({ jobId: activeJobId, rowId }).unwrap();
      refetchJob();
      refetchSummary();
      refetchRows();
    } catch (err: any) {
      alert(err?.data?.message || 'Failed to remove row.');
    }
  };

  const handleRemoveAllErrors = async () => {
    if (!activeJobId) return;
    if (
      !confirm(
        'Remove all ERROR rows from this staged timetable import? Removed rows will not be committed.',
      )
    ) {
      return;
    }
    try {
      await removeErrorRows({ jobId: activeJobId }).unwrap();
      setFilters((prev) => ({ ...prev, status: '', errorCode: '', errorField: '', page: 1 }));
      refetchJob();
      refetchSummary();
      refetchRows();
    } catch (err: any) {
      alert(err?.data?.message || 'Failed to remove error rows.');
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
      refetchSummary();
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
      setPreviewData(null);
      setColumnMapping({});
    } catch (err: any) {
      alert(err?.data?.message || 'Failed to cancel import job.');
    }
  };

  const totalPages = rowsData ? Math.max(1, Math.ceil(rowsData.total / rowsData.pageSize)) : 1;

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
            Map spreadsheet columns, preview DB rows, filter errors, and stage weekly timetable patterns.
          </p>
        </div>

        {/* Tab Controls */}
        <div className="flex items-center gap-1 bg-slate-900 border border-slate-800 p-1 rounded-xl">
          <button
            type="button"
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
            type="button"
            onClick={() => {
              if (activeTab === 'history') {
                refetchHistory();
              } else {
                setActiveTab('history');
              }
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
              type="button"
              onClick={() => refetchHistory()}
              className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition cursor-pointer"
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
                      <button
                        type="button"
                        onClick={() => {
                          setActiveJobId(job.id);
                          setFilters(DEFAULT_FILTERS);
                          setActiveTab('wizard');
                        }}
                        className="px-3 py-1 bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 rounded-lg text-xs font-semibold cursor-pointer"
                      >
                        {job.status === ImportJobStatus.STAGED ? 'Resume Review' : 'Open Job'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Upload + Mapping Step */}
          {!activeJobId ? (
            <div className="bg-slate-900/40 rounded-2xl border border-slate-800/80 p-6 sm:p-8 shadow-xl max-w-4xl mx-auto">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
                <div>
                  <h2 className="text-base font-bold text-white flex items-center gap-2">
                    <Upload className="w-5 h-5 text-indigo-400" />
                    <span>Upload &amp; Map Timetable Spreadsheet</span>
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Upload CSV or XLSX, pick the worksheet tab, verify column mapping, and stage for DB preview.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={downloadTimetableTemplate}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-700 bg-slate-800/80 hover:bg-slate-800 text-xs font-semibold text-slate-200 transition cursor-pointer shrink-0"
                >
                  <Download className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Download Sample CSV</span>
                </button>
              </div>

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

              <form onSubmit={handleUpload} className="space-y-5">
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

                <div className="border-2 border-dashed border-slate-700/80 rounded-2xl p-6 text-center hover:border-indigo-500/60 transition bg-slate-950/40">
                  <FileSpreadsheet className="w-10 h-10 text-slate-500 mx-auto mb-3" />
                  <input
                    type="file"
                    accept=".csv,.xlsx"
                    onChange={handleFileChange}
                    className="block w-full text-xs text-slate-400 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-indigo-600 file:text-white hover:file:bg-indigo-500 cursor-pointer"
                  />
                  <p className="text-[11px] text-slate-500 mt-2">
                    Max file size: 5 MB. Supported formats: CSV, XLSX. Select a file to preview columns and map fields.
                  </p>
                </div>

                {isPreviewing && !previewData && (
                  <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-400">
                    <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
                    <span>Reading spreadsheet headers &amp; sample rows...</span>
                  </div>
                )}

                {previewData && (
                  <ColumnMappingPanel
                    preview={previewData}
                    columnMapping={columnMapping}
                    onChangeMapping={(sourceHeader, targetColumn) =>
                      setColumnMapping((prev) => ({
                        ...prev,
                        [sourceHeader]: targetColumn,
                      }))
                    }
                    onResetMapping={() => setColumnMapping(previewData.suggestedMapping)}
                    onSelectSheet={(sheetName) => {
                      if (file) runPreview(file, sheetName);
                    }}
                    isLoadingSheet={isPreviewing}
                  />
                )}

                {/* CSV Columns Format Guide */}
                <div className="p-4 bg-slate-950/60 border border-slate-800/80 rounded-xl space-y-2 text-xs">
                  <span className="font-semibold text-slate-300">Target Timetable Fields:</span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
                    <div>
                      <span className="text-emerald-400 font-semibold">Core Schedule Columns:</span>
                      <ul className="list-disc pl-4 text-slate-400 space-y-0.5 mt-1 font-mono">
                        <li>batch_code <span className="text-slate-500">(e.g. CSE14)</span></li>
                        <li>day <span className="text-slate-500">(1-5 or MON-FRI)</span></li>
                        <li>period <span className="text-slate-500">(1-8)</span></li>
                        <li>periods <span className="text-slate-500">(duration: 1-4, default 1)</span></li>
                        <li>subject_code <span className="text-slate-500">(or short_name)</span></li>
                      </ul>
                    </div>
                    <div>
                      <span className="text-indigo-400 font-semibold">Teacher, Room &amp; Section:</span>
                      <ul className="list-disc pl-4 text-slate-400 space-y-0.5 mt-1 font-mono">
                        <li>teacher <span className="text-slate-500">(initials e.g. SR, or email)</span></li>
                        <li>partition <span className="text-slate-500">(e.g. LAB, VA301; blank for batch)</span></li>
                        <li>section <span className="text-slate-500">(e.g. G1, DV1; blank for batch)</span></li>
                        <li>room <span className="text-slate-500">(e.g. KC-204, LAB-3)</span></li>
                        <li>kind <span className="text-slate-500">(LECTURE, THEORY, LAB)</span></li>
                      </ul>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    disabled={!file || isUploading || isPreviewing}
                    className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-xl shadow-lg shadow-indigo-600/20 transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {isUploading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Upload className="w-4 h-4" />
                    )}
                    <span>Parse &amp; Stage Timetable</span>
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
                    {activeJob?.fileName || 'Timetable'} &bull; Total:{' '}
                    <strong className="text-white">{activeJob?.totalRows ?? 0}</strong> &bull; Valid:{' '}
                    <strong className="text-emerald-400">{activeJob?.validRows ?? 0}</strong> &bull; Errors:{' '}
                    <strong className="text-rose-400">{activeJob?.errorRows ?? 0}</strong>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {activeJob?.status === ImportJobStatus.STAGED && (
                    <button
                      type="button"
                      onClick={handleRevalidate}
                      disabled={isRevalidating}
                      className="px-3 py-1.5 rounded-xl border border-indigo-500/30 bg-indigo-600/10 hover:bg-indigo-600/20 text-indigo-300 text-xs font-semibold transition cursor-pointer flex items-center gap-1.5"
                      title="Re-validate staged rows against current database rules and group subjects"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isRevalidating ? 'animate-spin' : ''}`} />
                      <span>{isRevalidating ? 'Re-validating...' : 'Re-validate'}</span>
                    </button>
                  )}

                  {activeJob?.status === ImportJobStatus.STAGED && (
                    <button
                      type="button"
                      onClick={handleCancelJob}
                      className="px-3 py-1.5 rounded-xl border border-slate-800 hover:bg-slate-800 text-slate-400 hover:text-white text-xs font-semibold transition cursor-pointer"
                    >
                      Cancel Staged Job
                    </button>
                  )}

                  {activeJob?.status !== ImportJobStatus.STAGED && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveJobId(null);
                        setSuccessMsg(null);
                      }}
                      className="px-3 py-1.5 rounded-xl border border-slate-800 hover:bg-slate-800 text-slate-300 text-xs font-semibold transition cursor-pointer"
                    >
                      Start New Import
                    </button>
                  )}

                  {activeJob?.status === ImportJobStatus.STAGED && (
                    <button
                      type="button"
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

              {/* Validation Summary & Advanced Data-Table Filter Bar */}
              <ImportSummaryAndFilterBar
                jobStatus={activeJob?.status}
                summary={summaryData}
                filters={filters}
                onChangeFilters={(next) => setFilters((prev) => ({ ...prev, ...next }))}
                onResetFilters={() => setFilters(DEFAULT_FILTERS)}
                onRemoveAllErrors={handleRemoveAllErrors}
                isRemovingErrors={isRemovingErrors}
                totalRowsFallback={activeJob?.totalRows ?? 0}
                validRowsFallback={activeJob?.validRows ?? 0}
                errorRowsFallback={activeJob?.errorRows ?? 0}
                removedRowsFallback={activeJob?.removedRows ?? 0}
              />

              {/* Staged DB Preview Rows Table */}
              <div className="bg-slate-900/40 rounded-2xl border border-slate-800/80 overflow-hidden shadow-xl">
                {loadingRows ? (
                  <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-400">
                    <Loader2 className="w-7 h-7 animate-spin text-indigo-400" />
                    <span className="text-xs">Loading staged timetable rows...</span>
                  </div>
                ) : (rowsData?.items || []).length > 0 ? (
                  <>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs text-slate-300">
                        <thead className="bg-slate-950/80 text-[11px] font-semibold text-slate-400 uppercase tracking-wider border-b border-slate-800">
                          <tr>
                            <th className="py-3 px-3">#</th>
                            <th className="py-3 px-3">DB Plan</th>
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
                            const isRemoved = row.status === ImportRowStatus.REMOVED;
                            const raw = (row.raw || {}) as Record<string, any>;
                            const norm = (row.normalized || {}) as Record<string, any>;

                            const batchVal = String(
                              norm.batchCode ?? raw.batch_code ?? raw.batchCode ?? raw.batch ?? '-',
                            );
                            const dayNum = norm.dayOfWeek;
                            const dayVal = dayNum
                              ? `${dayNum} (${DAY_NAMES[dayNum] || ''})`
                              : String(raw.day ?? raw.day_of_week ?? raw.dayOfWeek ?? '-');
                            const periodVal = String(
                              norm.periodNumber ?? raw.period ?? raw.period_number ?? raw.periodNumber ?? '-',
                            );
                            const periodsVal = String(
                              norm.durationPeriods ?? raw.periods ?? raw.durationPeriods ?? '1',
                            );
                            const partitionVal = String(
                              norm.sectionPartition ?? raw.partition ?? '-',
                            );
                            const sectionVal = String(
                              norm.sectionCode ?? raw.section ?? raw.sub_group ?? raw.subGroup ?? '-',
                            );
                            const subjectVal = String(
                              norm.subjectCode ?? raw.subject_code ?? raw.subjectCode ?? raw.subject ?? '-',
                            );
                            const teacherVal = String(
                              norm.teacherName ||
                                norm.teacherEmail ||
                                raw.teacher ||
                                raw.teacher_email ||
                                raw.teacherEmail ||
                                raw.short_code ||
                                '-',
                            );
                            const roomVal = String(
                              norm.room ?? raw.room ?? raw.roomLabel ?? raw.room_label ?? '-',
                            );
                            const kindVal = String(
                              norm.kind ?? raw.kind ?? raw.slot_kind ?? raw.slotKind ?? 'LECTURE',
                            );

                            const batchBad = cellHasError(row, ['batch_code', 'batchCode']);
                            const dayBad = cellHasError(row, ['day', 'day_of_week']);
                            const periodBad = cellHasError(row, ['period', 'periods', 'slot']);
                            const sectionBad = cellHasError(row, ['partition', 'section', 'sub_group']);
                            const subjectBad = cellHasError(row, ['subject_code', 'subjectCode']);
                            const teacherBad = cellHasError(row, ['teacher', 'teacher_email']);
                            const kindBad = cellHasError(row, ['kind']);

                            return (
                              <tr
                                key={row.id}
                                className={`hover:bg-slate-850/40 transition ${
                                  isError
                                    ? 'bg-rose-950/10'
                                    : isRemoved
                                    ? 'opacity-50 bg-slate-950/40'
                                    : ''
                                }`}
                              >
                                <td className="py-2.5 px-3 font-bold text-white">
                                  {row.rowNumber}
                                </td>
                                <td className="py-2.5 px-3">
                                  <div className="flex flex-col gap-1 items-start font-sans">
                                    {isError ? (
                                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30">
                                        <XCircle className="w-3 h-3" />
                                        <span>ERROR</span>
                                      </span>
                                    ) : isRemoved ? (
                                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-700/40 text-slate-300 border border-slate-600/40">
                                        REMOVED
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                                        <CheckCircle2 className="w-3 h-3" />
                                        <span>VALID</span>
                                      </span>
                                    )}
                                    {row.plannedAction === ImportPlannedAction.INSERT && (
                                      <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                                        INSERT
                                      </span>
                                    )}
                                    {row.plannedAction === ImportPlannedAction.UPDATE && (
                                      <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded bg-sky-500/10 text-sky-300 border border-sky-500/20">
                                        UPDATE
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td
                                  className={`py-2.5 px-3 font-bold ${
                                    batchBad ? 'text-rose-300 bg-rose-500/10' : 'text-white'
                                  }`}
                                >
                                  {batchVal}
                                </td>
                                <td
                                  className={`py-2.5 px-3 ${
                                    dayBad ? 'text-rose-300 bg-rose-500/10' : 'text-slate-200'
                                  }`}
                                >
                                  {dayVal}
                                </td>
                                <td
                                  className={`py-2.5 px-3 font-bold ${
                                    periodBad ? 'text-rose-300 bg-rose-500/10' : 'text-slate-200'
                                  }`}
                                >
                                  {periodVal !== '-' ? `P${periodVal}` : '-'}
                                </td>
                                <td className="py-2.5 px-3 text-indigo-300">{periodsVal}</td>
                                <td
                                  className={`py-2.5 px-3 ${
                                    sectionBad ? 'text-rose-300 bg-rose-500/10' : 'text-slate-300'
                                  }`}
                                >
                                  {partitionVal !== '-' && partitionVal !== 'null' ? (
                                    <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                                      {partitionVal}
                                    </span>
                                  ) : (
                                    <span className="text-slate-500">-</span>
                                  )}
                                </td>
                                <td
                                  className={`py-2.5 px-3 ${
                                    sectionBad ? 'text-rose-300 bg-rose-500/10' : 'text-slate-300'
                                  }`}
                                >
                                  {sectionVal !== '-' && sectionVal !== 'null' ? (
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold">
                                      {sectionVal}
                                    </span>
                                  ) : (
                                    <span className="text-slate-500">-</span>
                                  )}
                                </td>
                                <td
                                  className={`py-2.5 px-3 font-bold ${
                                    subjectBad ? 'text-rose-300 bg-rose-500/10' : 'text-amber-300'
                                  }`}
                                >
                                  {subjectVal}
                                </td>
                                <td
                                  className={`py-2.5 px-3 ${
                                    teacherBad ? 'text-rose-300 bg-rose-500/10' : 'text-slate-300'
                                  }`}
                                >
                                  {teacherVal}
                                </td>
                                <td className="py-2.5 px-3 text-slate-300">
                                  {roomVal !== '-' && roomVal !== 'null' ? (
                                    <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                                      {roomVal}
                                    </span>
                                  ) : (
                                    <span className="text-slate-500">-</span>
                                  )}
                                </td>
                                <td
                                  className={`py-2.5 px-3 text-[10px] ${
                                    kindBad ? 'text-rose-300 bg-rose-500/10' : 'text-slate-400'
                                  }`}
                                >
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
                                                  Subject not in batch&apos;s group list. Add to group or change subject in CSV.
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
                                              <span>
                                                <strong className="font-mono text-[10px] text-rose-200 mr-1">
                                                  [{err.field}]
                                                </strong>
                                                {err.message || String(err)}
                                              </span>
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
                                  {activeJob?.status === ImportJobStatus.STAGED && (
                                    <div className="flex items-center justify-end gap-1">
                                      <button
                                        type="button"
                                        onClick={() => handleOpenEditRow(row)}
                                        className="p-1 text-slate-400 hover:text-white rounded hover:bg-slate-800 transition cursor-pointer"
                                        title="Edit Row Values"
                                      >
                                        <Edit2 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveRow(row.id)}
                                        className="p-1 text-slate-500 hover:text-rose-400 rounded hover:bg-slate-800 transition cursor-pointer"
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

                    {/* Pagination Footer */}
                    {rowsData && rowsData.total > 0 && (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3 border-t border-slate-800 bg-slate-950/50 text-xs text-slate-400">
                        <span>
                          Showing{' '}
                          <strong className="text-white">
                            {(rowsData.page - 1) * rowsData.pageSize + 1}
                          </strong>
                          –
                          <strong className="text-white">
                            {Math.min(rowsData.page * rowsData.pageSize, rowsData.total)}
                          </strong>{' '}
                          of <strong className="text-white">{rowsData.total}</strong> filtered rows
                        </span>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={filters.page <= 1}
                            onClick={() =>
                              setFilters((prev) => ({
                                ...prev,
                                page: Math.max(1, prev.page - 1),
                              }))
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300 disabled:opacity-40 cursor-pointer"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                            <span>Prev</span>
                          </button>
                          <span className="font-mono text-slate-300">
                            Page {rowsData.page} / {totalPages}
                          </span>
                          <button
                            type="button"
                            disabled={filters.page >= totalPages}
                            onClick={() =>
                              setFilters((prev) => ({
                                ...prev,
                                page: Math.min(totalPages, prev.page + 1),
                              }))
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300 disabled:opacity-40 cursor-pointer"
                          >
                            <span>Next</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="py-16 text-center text-slate-500">
                    <p>No staged rows match the selected filters.</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Inline Edit Row Modal */}
          {editingRow && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
              <form
                onSubmit={handleSaveRow}
                className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-4"
              >
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <h2 className="text-base font-bold text-white">
                    Edit Staged Row #{editingRow.rowNumber}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setEditingRow(null)}
                    className="p-1 text-slate-400 hover:text-white rounded cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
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
                    type="button"
                    onClick={() => setEditingRow(null)}
                    className="px-4 py-2 text-xs text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isUpdatingRow}
                    className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl shadow-md transition flex items-center gap-2 cursor-pointer"
                  >
                    {isUpdatingRow && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Save &amp; Re-validate</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
