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
  GraduationCap,
  ChevronLeft,
  ChevronRight,
  Building2,
} from 'lucide-react';
import {
  usePreviewImportMutation,
  useStageImportMutation,
  useGetImportJobsQuery,
  useGetImportJobQuery,
  useGetImportSummaryQuery,
  useGetImportRowsQuery,
  useGetBatchesQuery,
  useGetDepartmentsQuery,
  useUpdateImportRowMutation,
  useRemoveImportRowMutation,
  useRemoveImportErrorRowsMutation,
  useCommitImportMutation,
  useCancelImportMutation,
  useRetrieveImportCredentialsMutation,
} from '../api/apiSlice';
import {
  ImportJobType,
  ImportJobStatus,
  ImportRowStatus,
  ImportPlannedAction,
  formatAcademicYear,
  type ImportPreviewResponse,
  type ImportRowResponse,
} from '@xconnect/contracts';
import { ColumnMappingPanel } from '../components/imports/ColumnMappingPanel';
import {
  ImportSummaryAndFilterBar,
  type RowFilterState,
} from '../components/imports/ImportSummaryAndFilterBar';

function sanitizeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? '');
  const neutralized = /^[=+\-@]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function downloadTemplate(type: ImportJobType) {
  const isStudents = type === ImportJobType.STUDENTS;
  const csv = isStudents
    ? [
        'admission_number,name,phone,college_email,batch_code,sub_group',
        'ADM2026001,Aarav Sharma,9876543210,aarav.sharma@college.edu,CSE14,G1',
        'ADM2026002,Diya Verma,9876543211,diya.verma@college.edu,CSE14,G2',
      ].join('\n')
    : [
        'name,email,department_code,short_code,employee_id,phone',
        'Dr. Shweta Roy,shweta.roy@college.edu,CSE,SR,EMP101,9876500001',
        'Prof. Vivek Kumar,vivek.kumar@college.edu,CSE,VK,EMP102,9876500002',
      ].join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute(
    'download',
    isStudents ? 'students-import-template.csv' : 'teachers-import-template.csv',
  );
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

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

export const ImportWizardPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'wizard' | 'history'>('wizard');
  const [importType, setImportType] = useState<ImportJobType>(ImportJobType.STUDENTS);
  const [file, setFile] = useState<File | null>(null);
  const [previewData, setPreviewData] = useState<ImportPreviewResponse | null>(null);
  const [columnMapping, setColumnMapping] = useState<Record<string, string>>({});
  const [selectedSheet, setSelectedSheet] = useState<string | undefined>(undefined);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [filters, setFilters] = useState<RowFilterState>(DEFAULT_FILTERS);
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
  const { data: summaryData, refetch: refetchSummary } = useGetImportSummaryQuery(
    activeJobId || '',
    { skip: !activeJobId },
  );

  // Progress polling while committing
  React.useEffect(() => {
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
  } = useGetImportRowsQuery(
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

  const { data: batchesData } = useGetBatchesQuery({ pageSize: 100 });
  const { data: departmentsData } = useGetDepartmentsQuery({ pageSize: 100 });

  const [previewImport, { isLoading: previewing }] = usePreviewImportMutation();
  const [stageImport, { isLoading: staging }] = useStageImportMutation();
  const [updateRow, { isLoading: updatingRow }] = useUpdateImportRowMutation();
  const [removeRow, { isLoading: removingRow }] = useRemoveImportRowMutation();
  const [removeErrorRows, { isLoading: removingErrors }] = useRemoveImportErrorRowsMutation();
  const [commitImport, { isLoading: committing }] = useCommitImportMutation();
  const [cancelImport, { isLoading: cancelling }] = useCancelImportMutation();
  const [retrieveCreds, { isLoading: retrievingCreds }] = useRetrieveImportCredentialsMutation();

  const runPreview = async (
    targetFile: File,
    type: ImportJobType,
    sheet?: string,
  ) => {
    setErrorMessage(null);
    try {
      const typeParam = type === ImportJobType.STUDENTS ? 'students' : 'teachers';
      const res = await previewImport({
        type: typeParam,
        file: targetFile,
        sheetName: sheet,
      }).unwrap();
      setPreviewData(res);
      setSelectedSheet(res.selectedSheet);
      setColumnMapping(res.suggestedMapping);
    } catch (err: any) {
      setPreviewData(null);
      setColumnMapping({});
      setErrorMessage(
        err?.data?.message || err?.data?.code || 'Failed to inspect spreadsheet.',
      );
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    if (picked) {
      setFile(picked);
      setSelectedSheet(undefined);
      runPreview(picked, importType);
    }
  };

  const handleSelectEntityType = (nextType: ImportJobType) => {
    setImportType(nextType);
    if (file) {
      runPreview(file, nextType, selectedSheet);
    }
  };

  const handleStage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setErrorMessage(null);

    try {
      const typeParam = importType === ImportJobType.STUDENTS ? 'students' : 'teachers';
      const result = await stageImport({
        type: typeParam,
        file,
        sheetName: selectedSheet,
        columnMapping: Object.keys(columnMapping).length > 0 ? columnMapping : undefined,
      }).unwrap();
      setActiveJobId(result.id);
      setFilters(DEFAULT_FILTERS);
      setFile(null);
      setPreviewData(null);
      setColumnMapping({});
    } catch (err: any) {
      setErrorMessage(err?.data?.message || err?.data?.code || 'Failed to upload and stage file.');
    }
  };

  const handleOpenEditRow = (row: ImportRowResponse) => {
    setEditingRow(row);
    const existing = (row.normalized || row.raw || {}) as Record<string, any>;
    const isTeacher = activeJob?.type === ImportJobType.TEACHERS;

    if (isTeacher) {
      setEditFields({
        name: existing.name ?? '',
        email: existing.email ?? '',
        departmentCode: existing.departmentCode ?? existing.department_code ?? '',
        shortCode: existing.shortCode ?? existing.short_code ?? '',
        employeeId: existing.employeeId ?? existing.employee_id ?? '',
        phone: existing.phone ?? '',
      });
    } else {
      const sectionsArr = Array.isArray(existing.sections) ? existing.sections : [];
      const sectionsStr = sectionsArr
        .map((s: any) => `${s.partition}:${s.code}`)
        .join(', ');

      setEditFields({
        admissionNumber: existing.admissionNumber ?? existing.admission_number ?? '',
        name: existing.name ?? '',
        phone: existing.phone ?? '',
        collegeEmail: existing.collegeEmail ?? existing.college_email ?? '',
        batchCode: existing.batchCode ?? existing.batch_code ?? '',
        subGroup: existing.subGroup ?? existing.sub_group ?? '',
        sectionsText: sectionsStr,
      });
    }
  };

  const handleSaveEditRow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeJobId || !editingRow) return;

    const isTeacher = activeJob?.type === ImportJobType.TEACHERS;
    let fieldsPayload: Record<string, any>;

    if (isTeacher) {
      fieldsPayload = {
        name: editFields.name ?? '',
        email: editFields.email ?? '',
        departmentCode: editFields.departmentCode ?? '',
        shortCode: editFields.shortCode?.trim() ? editFields.shortCode.trim() : null,
        employeeId: editFields.employeeId?.trim() ? editFields.employeeId.trim() : null,
        phone: editFields.phone?.trim() ? editFields.phone.trim() : null,
      };
    } else {
      const parsedSections = (editFields.sectionsText || '')
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean)
        .map((pair) => {
          const [partition, code] = pair.split(':').map((s) => s.trim());
          return partition && code ? { partition, code } : null;
        })
        .filter(Boolean);

      fieldsPayload = {
        admissionNumber: editFields.admissionNumber ?? '',
        name: editFields.name ?? '',
        phone: editFields.phone ?? '',
        collegeEmail: editFields.collegeEmail ?? '',
        batchCode: editFields.batchCode ?? '',
        subGroup: editFields.subGroup?.trim() ? editFields.subGroup.trim() : null,
        ...(editFields.sectionsText !== undefined ? { sections: parsedSections } : {}),
      };
    }

    try {
      await updateRow({
        jobId: activeJobId,
        rowId: editingRow.id,
        fields: fieldsPayload,
      }).unwrap();
      setEditingRow(null);
      refetchJob();
      refetchSummary();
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
      refetchSummary();
      refetchRows();
    } catch (err: any) {
      alert(err?.data?.message || 'Failed to remove row');
    }
  };

  const handleRemoveAllErrors = async () => {
    if (!activeJobId) return;
    if (
      !confirm(
        `Remove all ${activeJob?.errorRows ?? 0} error rows from this staged import? Valid rows will remain ready to commit.`,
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
      alert(err?.data?.message || 'Failed to remove error rows');
    }
  };

  const handleCommit = async () => {
    if (!activeJobId) return;
    try {
      await commitImport({ jobId: activeJobId, skipErrorRows: skipErrors }).unwrap();
      refetchJob();
      refetchSummary();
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
      refetchSummary();
      refetchJobs();
    } catch (err: any) {
      alert(err?.data?.message || 'Cancel failed');
    }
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
      URL.revokeObjectURL(url);
    } catch (err: any) {
      alert(err?.data?.message || 'Credential export failed');
    }
  };

  const rows = rowsData?.items || [];
  const totalFiltered = rowsData?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / filters.pageSize));
  const isTeacherJob = activeJob?.type === ImportJobType.TEACHERS;

  const hasFieldError = (row: ImportRowResponse, fieldNames: string[]): boolean => {
    return (row.errors || []).some((e) =>
      fieldNames.some((fn) => e.field.toLowerCase() === fn.toLowerCase()),
    );
  };

  const mappedTargetsSet = new Set(
    Object.values(columnMapping).filter((v) => v && v !== '__ignore__'),
  );
  const missingRequiredPreview = previewData
    ? previewData.targetColumns.filter((c) => c.required && !mappedTargetsSet.has(c.key))
    : [];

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
            Preview spreadsheets, remap columns, filter missing/invalid fields, inspect DB preview rows, and commit students or teachers.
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
                        setFilters(DEFAULT_FILTERS);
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
          {/* Step 1: Upload & Column Mapping */}
          {!activeJobId ? (
            <div className="space-y-6 max-w-4xl mx-auto">
              <div className="p-7 rounded-2xl bg-slate-900/60 border border-slate-800/80">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
                  <div>
                    <h2 className="text-lg font-bold text-white">Step 1: Upload &amp; Map Columns</h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Choose roster type, select a .csv or .xlsx file, preview its sheets/columns, and map columns to DB fields.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => downloadTemplate(importType)}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 font-medium flex items-center gap-1.5 transition cursor-pointer shrink-0"
                  >
                    <Download className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Download {importType === ImportJobType.STUDENTS ? 'Student' : 'Teacher'} Template</span>
                  </button>
                </div>

                {errorMessage && (
                  <div className="mb-5 p-3.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs flex items-center gap-2">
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
                        onClick={() => handleSelectEntityType(ImportJobType.STUDENTS)}
                        className={`p-3.5 rounded-xl border text-sm font-medium transition cursor-pointer text-left ${
                          importType === ImportJobType.STUDENTS
                            ? 'bg-indigo-600/20 border-indigo-500 text-indigo-300'
                            : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                        }`}
                      >
                        <div className="font-semibold text-white">Students Roster</div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          Admission #, Name, Email, Phone, BatchCode, SubGroup / Sections
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSelectEntityType(ImportJobType.TEACHERS)}
                        className={`p-3.5 rounded-xl border text-sm font-medium transition cursor-pointer text-left ${
                          importType === ImportJobType.TEACHERS
                            ? 'bg-indigo-600/20 border-indigo-500 text-indigo-300'
                            : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                        }`}
                      >
                        <div className="font-semibold text-white">Faculty Members</div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          Name, Email, Department, Short Code, EmployeeId, Phone
                        </div>
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
                      Spreadsheet File (.csv or .xlsx)
                    </label>
                    <label className="border-2 border-dashed border-slate-700 hover:border-indigo-500/80 rounded-2xl p-7 flex flex-col items-center justify-center cursor-pointer bg-slate-950/40 hover:bg-slate-950/70 transition group">
                      {previewing ? (
                        <Loader2 className="w-8 h-8 text-indigo-400 animate-spin" />
                      ) : (
                        <Upload className="w-8 h-8 text-slate-400 group-hover:text-indigo-400 group-hover:scale-110 transition" />
                      )}
                      <span className="text-sm font-medium text-slate-200 mt-3">
                        {file ? file.name : 'Click to select or drag and drop file'}
                      </span>
                      <span className="text-xs text-slate-500 mt-1">
                        {file ? `${(file.size / 1024).toFixed(1)} KB` : 'CSV or XLSX up to 5 MB (max 5,000 rows)'}
                      </span>
                      <input
                        type="file"
                        accept=".csv,.xlsx"
                        onChange={handleFileChange}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {previewData && (
                    <ColumnMappingPanel
                      preview={previewData}
                      columnMapping={columnMapping}
                      onChangeMapping={(sourceHeader, targetCol) =>
                        setColumnMapping((prev) => ({ ...prev, [sourceHeader]: targetCol }))
                      }
                      onResetMapping={() => setColumnMapping(previewData.suggestedMapping)}
                      onSelectSheet={(sheet) => file && runPreview(file, importType, sheet)}
                      isLoadingSheet={previewing}
                      allowCustomSections={importType === ImportJobType.STUDENTS}
                    />
                  )}

                  <button
                    type="submit"
                    disabled={!file || staging || previewing || (previewData !== null && missingRequiredPreview.length > 0)}
                    className="w-full py-3 bg-indigo-600 hover:bg-indigo-500 text-white font-medium rounded-xl shadow-lg shadow-indigo-600/30 flex items-center justify-center gap-2 transition disabled:opacity-50 cursor-pointer text-sm"
                  >
                    {staging ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Validating &amp; Staging Rows...</span>
                      </>
                    ) : (
                      <span>Validate &amp; Stage Rows for DB Preview</span>
                    )}
                  </button>
                </form>
              </div>
            </div>
          ) : (
            /* Active Job Dashboard */
            <div className="space-y-5">
              {/* Job Status Banner */}
              <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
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
                    Job ID: <span className="font-mono">{activeJob?.id}</span>
                  </p>
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    onClick={() => {
                      refetchJob();
                      refetchSummary();
                      refetchRows();
                    }}
                    className="p-2 text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-xl transition cursor-pointer"
                    title="Refresh Data"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => {
                      setActiveJobId(null);
                      setFilters(DEFAULT_FILTERS);
                    }}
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
                        onChange={(e) => setSkipErrors(e.target.checked)}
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
                      onClick={() => setShowCredWarningModal(true)}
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

              {/* Short Summary & Advanced Filter Bar */}
              <ImportSummaryAndFilterBar
                jobStatus={activeJob?.status}
                summary={summaryData}
                filters={filters}
                onChangeFilters={(next) => setFilters((prev) => ({ ...prev, ...next }))}
                onResetFilters={() => setFilters(DEFAULT_FILTERS)}
                onRemoveAllErrors={handleRemoveAllErrors}
                isRemovingErrors={removingErrors}
                totalRowsFallback={activeJob?.totalRows ?? 0}
                validRowsFallback={activeJob?.validRows ?? 0}
                errorRowsFallback={activeJob?.errorRows ?? 0}
                removedRowsFallback={activeJob?.removedRows ?? 0}
              />

              {/* Structured DB Preview Data Table */}
              <div className="rounded-2xl bg-slate-900/60 border border-slate-800/80 overflow-hidden">
                {loadingRows ? (
                  <div className="py-16 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
                    <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
                    <span>Loading DB preview rows...</span>
                  </div>
                ) : rows.length ? (
                  <>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs text-slate-300">
                        <thead className="text-[11px] uppercase bg-slate-950/70 text-slate-400 border-b border-slate-800">
                          <tr>
                            <th className="px-3 py-3 font-semibold">#</th>
                            <th className="px-3 py-3 font-semibold">Status</th>
                            <th className="px-3 py-3 font-semibold">DB Action</th>
                            {isTeacherJob ? (
                              <>
                                <th className="px-3 py-3 font-semibold">Name</th>
                                <th className="px-3 py-3 font-semibold">Email</th>
                                <th className="px-3 py-3 font-semibold">Dept</th>
                                <th className="px-3 py-3 font-semibold">Initials</th>
                                <th className="px-3 py-3 font-semibold">Emp ID</th>
                                <th className="px-3 py-3 font-semibold">Phone</th>
                              </>
                            ) : (
                              <>
                                <th className="px-3 py-3 font-semibold">Admission #</th>
                                <th className="px-3 py-3 font-semibold">Name</th>
                                <th className="px-3 py-3 font-semibold">Phone</th>
                                <th className="px-3 py-3 font-semibold">College Email</th>
                                <th className="px-3 py-3 font-semibold">Batch</th>
                                <th className="px-3 py-3 font-semibold">SubGroup / Sections</th>
                              </>
                            )}
                            <th className="px-3 py-3 font-semibold">Validation / Outcome</th>
                            <th className="px-3 py-3 font-semibold text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60">
                          {rows.map((r) => {
                            const p = (r.normalized || r.raw || {}) as Record<string, any>;
                            const isErr = r.status === ImportRowStatus.ERROR;
                            const isRemoved = r.status === ImportRowStatus.REMOVED;

                            const cellClass = (errFields: string[], val: any) =>
                              hasFieldError(r, errFields) || !val
                                ? hasFieldError(r, errFields)
                                  ? 'px-3 py-2.5 bg-rose-950/30 text-rose-300 font-mono'
                                  : 'px-3 py-2.5 text-slate-500 italic'
                                : 'px-3 py-2.5 text-slate-200 font-mono';

                            return (
                              <tr
                                key={r.id}
                                className={`hover:bg-slate-800/30 transition ${
                                  isErr ? 'bg-rose-950/10' : isRemoved ? 'opacity-50' : ''
                                }`}
                              >
                                <td className="px-3 py-2.5 font-mono text-slate-400">
                                  {r.rowNumber}
                                </td>
                                <td className="px-3 py-2.5">
                                  <span
                                    className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase ${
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
                                <td className="px-3 py-2.5">
                                  {r.plannedAction ? (
                                    <span
                                      className={`text-[10px] px-2 py-0.5 rounded font-bold ${
                                        r.plannedAction === ImportPlannedAction.INSERT
                                          ? 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/30'
                                          : 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                                      }`}
                                    >
                                      {r.plannedAction}
                                    </span>
                                  ) : (
                                    <span className="text-slate-600">—</span>
                                  )}
                                </td>

                                {isTeacherJob ? (
                                  <>
                                    <td className={cellClass(['name'], p.name)}>
                                      {p.name || 'missing'}
                                    </td>
                                    <td className={cellClass(['email'], p.email)}>
                                      {p.email || 'missing'}
                                    </td>
                                    <td className={cellClass(['departmentCode', 'department_code'], p.departmentCode ?? p.department_code)}>
                                      {p.departmentCode || p.department_code || '—'}
                                    </td>
                                    <td className={cellClass(['shortCode', 'short_code'], p.shortCode ?? p.short_code)}>
                                      {p.shortCode || p.short_code || '—'}
                                    </td>
                                    <td className={cellClass(['employeeId', 'employee_id'], p.employeeId ?? p.employee_id)}>
                                      {p.employeeId || p.employee_id || '—'}
                                    </td>
                                    <td className={cellClass(['phone'], p.phone)}>
                                      {p.phone || '—'}
                                    </td>
                                  </>
                                ) : (
                                  <>
                                    <td className={cellClass(['admissionNumber', 'admission_number'], p.admissionNumber ?? p.admission_number)}>
                                      {p.admissionNumber || p.admission_number || 'missing'}
                                    </td>
                                    <td className={cellClass(['name'], p.name)}>
                                      {p.name || 'missing'}
                                    </td>
                                    <td className={cellClass(['phone'], p.phone)}>
                                      {p.phone || 'missing'}
                                    </td>
                                    <td className={cellClass(['collegeEmail', 'college_email'], p.collegeEmail ?? p.college_email)}>
                                      {p.collegeEmail || p.college_email || 'missing'}
                                    </td>
                                    <td className={cellClass(['batchCode', 'batch_code'], p.batchCode ?? p.batch_code)}>
                                      {p.batchCode || p.batch_code || 'missing'}
                                    </td>
                                    <td className="px-3 py-2.5 font-mono text-slate-300">
                                      {Array.isArray(p.sections) && p.sections.length > 0 ? (
                                        <div className="flex flex-wrap gap-1">
                                          {p.sections.map((s: any, idx: number) => (
                                            <span
                                              key={idx}
                                              className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px]"
                                            >
                                              {s.partition}:{s.code}
                                            </span>
                                          ))}
                                        </div>
                                      ) : (
                                        p.subGroup || p.sub_group || <span className="text-slate-500">—</span>
                                      )}
                                    </td>
                                  </>
                                )}

                                <td className="px-3 py-2.5 max-w-xs">
                                  {r.errors?.length ? (
                                    <div className="space-y-0.5">
                                      {r.errors.map((err, i) => (
                                        <div key={i} className="text-rose-400">
                                          <span className="font-semibold">{err.field}:</span>{' '}
                                          {err.message}
                                        </div>
                                      ))}
                                    </div>
                                  ) : r.outcome && r.outcome !== 'PENDING' ? (
                                    <span className="text-emerald-400 font-semibold">
                                      {r.outcome}
                                      {r.outcomeMessage ? ` — ${r.outcomeMessage}` : ''}
                                    </span>
                                  ) : (
                                    <span className="text-emerald-400">Ready</span>
                                  )}
                                </td>
                                <td className="px-3 py-2.5 text-right">
                                  {activeJob?.status === 'STAGED' && !isRemoved && (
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

                    {/* Pagination Bar */}
                    <div className="px-4 py-3 border-t border-slate-800 bg-slate-950/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-400">
                      <span>
                        Showing {(filters.page - 1) * filters.pageSize + 1}–
                        {Math.min(filters.page * filters.pageSize, totalFiltered)} of{' '}
                        <strong className="text-white">{totalFiltered}</strong> matching row(s)
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={filters.page <= 1}
                          onClick={() =>
                            setFilters((prev) => ({ ...prev, page: Math.max(1, prev.page - 1) }))
                          }
                          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                          <span>Prev</span>
                        </button>
                        <span className="font-mono text-slate-300">
                          Page {filters.page} / {totalPages}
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
                          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                        >
                          <span>Next</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="py-12 text-center text-slate-500 text-sm">
                    No rows match the active filters or search query.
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
                  Update normalized fields to fix validation errors before committing.
                </p>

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
                    const isBatchField = fieldKey === 'batchCode';
                    const isDeptField = fieldKey === 'departmentCode';
                    const isSubGroupField = fieldKey === 'subGroup';
                    const fieldError = editingRow.errors?.find(
                      (e) => e.field.toLowerCase() === fieldKey.toLowerCase(),
                    );

                    return (
                      <div key={fieldKey} className="space-y-1">
                        <div className="flex items-center justify-between">
                          <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider">
                            {fieldKey === 'sectionsText' ? 'Sections (PARTITION:CODE, ...)' : fieldKey}
                          </label>
                          {fieldError && (
                            <span className="text-[11px] text-red-400 font-medium">
                              {fieldError.message}
                            </span>
                          )}
                        </div>

                        {isBatchField && batchesData?.items?.length ? (
                          <div className="space-y-1.5 mb-1.5 p-2 rounded-lg bg-indigo-950/30 border border-indigo-500/30">
                            <label className="text-[11px] text-indigo-300 font-medium flex items-center gap-1">
                              <GraduationCap className="w-3.5 h-3.5" />
                              <span>Quick select active batch:</span>
                            </label>
                            <select
                              value=""
                              onChange={(e) => {
                                if (e.target.value) {
                                  setEditFields((prev) => ({
                                    ...prev,
                                    [fieldKey]: e.target.value,
                                  }));
                                }
                              }}
                              className="w-full px-2.5 py-1.5 bg-slate-950 border border-indigo-500/40 rounded-lg text-slate-100 text-xs focus:outline-none"
                            >
                              <option value="">Choose active batch...</option>
                              {batchesData.items.map((b) => (
                                <option key={b.id} value={b.code}>
                                  {b.code} ({formatAcademicYear(b.year)})
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : null}

                        {isDeptField && departmentsData?.items?.length ? (
                          <div className="space-y-1.5 mb-1.5 p-2 rounded-lg bg-indigo-950/30 border border-indigo-500/30">
                            <label className="text-[11px] text-indigo-300 font-medium flex items-center gap-1">
                              <Building2 className="w-3.5 h-3.5" />
                              <span>Quick select active department:</span>
                            </label>
                            <select
                              value=""
                              onChange={(e) => {
                                if (e.target.value) {
                                  setEditFields((prev) => ({
                                    ...prev,
                                    [fieldKey]: e.target.value,
                                  }));
                                }
                              }}
                              className="w-full px-2.5 py-1.5 bg-slate-950 border border-indigo-500/40 rounded-lg text-slate-100 text-xs focus:outline-none"
                            >
                              <option value="">Choose active department...</option>
                              {departmentsData.items.map((d) => (
                                <option key={d.id} value={d.code}>
                                  {d.code} — {d.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : null}

                        {isSubGroupField ? (
                          <select
                            value={editFields[fieldKey] || ''}
                            onChange={(e) =>
                              setEditFields((prev) => ({ ...prev, [fieldKey]: e.target.value }))
                            }
                            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700/80 text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                          >
                            <option value="">None (Whole Batch)</option>
                            <option value="G1">G1</option>
                            <option value="G2">G2</option>
                          </select>
                        ) : (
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
                        )}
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
                      <span>Save &amp; Re-validate</span>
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
                    <span>Confirm &amp; Download CSV</span>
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
